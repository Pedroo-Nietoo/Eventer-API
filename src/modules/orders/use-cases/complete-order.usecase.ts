import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OrderStatus } from '@common/enums/order-status.enum';
import { CreateTicketUseCase } from '@tickets/use-cases/create-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { OrdersRepository } from '@orders/repository/orders.repository';
import { Order } from '@orders/entities/order.entity';

@Injectable()
export class CompleteOrderUseCase {
  private readonly logger = new Logger(CompleteOrderUseCase.name);

  constructor(
    private readonly ordersRepository: OrdersRepository,
    private readonly dataSource: DataSource,
    private readonly createTicketUseCase: CreateTicketUseCase,
  ) { }

  async execute(orderId: string): Promise<void> {
    const order = await this.ordersRepository.findById(orderId);

    if (!order || order.status !== OrderStatus.PENDING) {
      this.logger.warn(
        `Pedido ${orderId} ignorado (Status atual: ${order?.status || 'Nulo'})`,
      );
      return;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.manager.update(
        Order,
        { id: orderId },
        { status: OrderStatus.PAID },
      );
      this.logger.log(`Status do pedido ${orderId} atualizado para PAID.`);

      const ticketType = await queryRunner.manager.findOne<TicketType>(
        TicketType,
        {
          where: { id: order.ticketTypeId },
          relations: { event: true },
          select: { event: { id: true } },
        },
      );

      if (!ticketType) {
        throw new NotFoundException('Lote de ingressos não encontrado.');
      }

      await this.createTicketUseCase.execute(
        { ticketTypeId: order.ticketTypeId, eventId: ticketType.event.id },
        order.userId,
        order.quantity,
        order.attendeeNames,
      );

      await queryRunner.commitTransaction();

      this.logger.log(
        `Processo de emissão finalizado para o pedido ${orderId}. Foram emitidos ${order.quantity} ingressos.`,
      );
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Erro crítico ao processar pedido ${orderId}. Transação revertida:`,
        error,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}