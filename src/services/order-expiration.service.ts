import { Inject, Injectable, Logger } from '@nestjs/common';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Order } from '@orders/entities/order.entity';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { DataSource, LessThan } from 'typeorm';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '@infra/stripe/ports/payment-gateway.port';

@Injectable()
export class OrderExpirationService {
  private readonly logger = new Logger(OrderExpirationService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ticketTypesRepository: TicketTypesRepository,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: PaymentGateway,
  ) {}

  async execute(): Promise<void> {
    const limit = new Date();
    limit.setMinutes(limit.getMinutes() - 15);

    const expiredOrders = await this.dataSource.getRepository(Order).find({
      where: { status: OrderStatus.PENDING, createdAt: LessThan(limit) },
      take: 50,
    });

    for (const order of expiredOrders) {
      try {
        if (order.stripeSessionId) {
          try {
            await this.paymentGateway.expireCheckoutSession(
              order.stripeSessionId,
            );
            this.logger.log(
              `Sessão Stripe ${order.stripeSessionId} cancelada com sucesso.`,
            );
          } catch (stripeError: unknown) {
            if (this.isSessionAlreadyPaidOrComplete(stripeError)) {
              this.logger.warn(
                `Sessão Stripe ${order.stripeSessionId} do pedido ${order.id} já está paga/completa. Mantendo pedido como PENDING para reconciliação pelo webhook.`,
              );
              continue;
            }

            const errorMessage =
              stripeError instanceof Error
                ? stripeError.message
                : 'Erro desconhecido no Stripe';

            this.logger.warn(
              `Não foi possível cancelar sessão no Stripe para o pedido ${order.id}. Motivo: ${errorMessage}`,
            );
          }
        }

        await this.dataSource.transaction(async (manager) => {
          const result = await manager.update(
            Order,
            { id: order.id, status: OrderStatus.PENDING },
            { status: OrderStatus.EXPIRED },
          );

          if (result.affected && result.affected > 0) {
            await this.ticketTypesRepository.incrementStock(
              order.ticketTypeId,
              order.quantity,
              manager,
            );

            this.logger.log(`Pedido ${order.id} expirado e estoque devolvido.`);
          }
        });
      } catch (error) {
        this.logger.error(
          `Falha ao processar expiração do pedido ${order.id}:`,
          error,
        );
      }
    }
  }

  private isSessionAlreadyPaidOrComplete(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }

    const message = error.message.toLowerCase();
    return (
      message.includes('complete') ||
      message.includes('paid') ||
      message.includes('succeeded')
    );
  }
}
