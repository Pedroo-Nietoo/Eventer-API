import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OrderStatus } from '@common/enums/order-status.enum';
import {
  CreateTicketUseCase,
  CreateTicketWithinTransactionResult,
} from '@tickets/use-cases/create-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { Order } from '@orders/entities/order.entity';

@Injectable()
export class CompleteOrderUseCase {
  private readonly logger = new Logger(CompleteOrderUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly createTicketUseCase: CreateTicketUseCase,
  ) {}

  async execute(orderId: string): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let committed = false;
    let orderQuantity = 0;
    let emissionResult: CreateTicketWithinTransactionResult;

    try {
      // Atualização condicional atômica garante idempotência contra execuções concorrentes.
      const updateResult = await queryRunner.manager.update(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: OrderStatus.PAID },
      );

      if (!updateResult.affected) {
        await queryRunner.rollbackTransaction();
        this.logger.warn(
          `Pedido ${orderId} ignorado (inexistente ou status diferente de PENDING).`,
        );
        return;
      }

      const order = await queryRunner.manager.findOne(Order, {
        where: { id: orderId },
      });

      if (!order) {
        throw new NotFoundException('Pedido não encontrado.');
      }

      orderQuantity = order.quantity;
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

      // O estoque já foi decrementado em CreateOrderUseCase ao reservar o pedido PENDING.
      emissionResult = await this.createTicketUseCase.executeWithinTransaction(
        { ticketTypeId: order.ticketTypeId, eventId: ticketType.event.id },
        order.userId,
        order.quantity,
        order.attendeeNames,
        queryRunner.manager,
        { skipStockDecrement: true, deferSideEffects: true },
      );

      await queryRunner.commitTransaction();
      committed = true;
    } catch (error) {
      if (!committed) {
        await queryRunner.rollbackTransaction();
      }
      this.logger.error(
        `Erro crítico ao processar pedido ${orderId}. Transação revertida:`,
        error,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }

    // Efeitos colaterais (invalidação de cache e e-mail) somente após o commit.
    await this.createTicketUseCase.dispatchPostCommitSideEffects(
      emissionResult.ticketTypeId,
      emissionResult.eventId,
      emissionResult.tokensMapping,
    );

    this.logger.log(
      `Processo de emissão finalizado para o pedido ${orderId}. Foram emitidos ${orderQuantity} ingressos.`,
    );
  }
}
