import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Order } from '@orders/entities/order.entity';
import { CompleteOrderUseCase } from '@orders/use-cases/complete-order.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { Job } from 'bullmq';
import { DataSource } from 'typeorm';

@Processor('orders-queue')
export class OrdersProcessor extends WorkerHost {
  private readonly logger = new Logger(OrdersProcessor.name);

  constructor(
    private readonly completeOrderUseCase: CompleteOrderUseCase,
    private readonly dataSource: DataSource,
    private readonly ticketTypesRepository: TicketTypesRepository,
  ) {
    super();
  }

  async process(job: Job<{ orderId: string }>): Promise<void> {
    const { orderId } = job.data;

    switch (job.name) {
      case 'complete-order-job':
        try {
          await this.completeOrderUseCase.execute(orderId);
        } catch (error) {
          this.logger.error(
            `Erro ao processar Job de finalização do pedido ${orderId}:`,
            error,
          );
          throw error;
        }
        return;

      case 'expire-order-job':
        try {
          await this.expireOrder(orderId);
        } catch (error) {
          this.logger.error(
            `Erro ao processar Job de expiração do pedido ${orderId}:`,
            error,
          );
          throw error;
        }
        return;

      default:
        this.logger.warn(
          `Job desconhecido recebido na fila orders-queue: ${job.name} (orderId: ${orderId}). Ignorando.`,
        );
    }
  }

  private async expireOrder(orderId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: orderId },
      });

      if (!order) {
        this.logger.warn(
          `Pedido ${orderId} não encontrado para expiração. Ignorando.`,
        );
        return;
      }

      const result = await manager.update(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: OrderStatus.EXPIRED },
      );

      if (result.affected && result.affected > 0) {
        await this.ticketTypesRepository.incrementStock(
          order.ticketTypeId,
          order.quantity,
          manager,
        );
        this.logger.log(
          `Pedido ${orderId} expirado via webhook e estoque devolvido.`,
        );
      } else {
        this.logger.warn(
          `Pedido ${orderId} ignorado na expiração (Status atual: ${order.status}).`,
        );
      }
    });
  }
}
