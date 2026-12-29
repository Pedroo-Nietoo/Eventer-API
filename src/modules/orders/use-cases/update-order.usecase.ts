import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UpdateOrderDto } from '@orders/dto/update-order.dto';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { OrderMapper } from '@orders/mappers/order.mapper';
import { OrderResponseDto } from '@orders/dto/order-response.dto';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Order } from '@orders/entities/order.entity';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';

const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> =
  {
    [OrderStatus.PENDING]: [
      OrderStatus.PAID,
      OrderStatus.CANCELLED,
      OrderStatus.EXPIRED,
      OrderStatus.FAILED,
    ],
    [OrderStatus.PAID]: [OrderStatus.CANCELLED, OrderStatus.REFUNDED],
    [OrderStatus.CANCELLED]: [],
    [OrderStatus.EXPIRED]: [],
    [OrderStatus.FAILED]: [],
    [OrderStatus.REFUNDED]: [],
  };

@Injectable()
export class UpdateOrderUseCase {
  private readonly logger = new Logger(UpdateOrderUseCase.name);

  constructor(
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly dataSource: DataSource,
  ) {}

  async execute(id: string, dto: UpdateOrderDto): Promise<OrderResponseDto> {
    try {
      const savedOrder = await this.dataSource.transaction(async (manager) => {
        // Lock pessimista sem joins para evitar erro do PostgreSQL em outer joins.
        const order = await manager.findOne(Order, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!order) {
          throw new NotFoundException(`Pedido com o ID ${id} não encontrado.`);
        }

        if (!dto || Object.keys(dto).length === 0) {
          return order;
        }

        const oldStatus = order.status;
        const newStatus = dto.status;

        if (!newStatus || oldStatus === newStatus) {
          const { status: ignoredStatus, ...fieldsToUpdate } = dto;
          void ignoredStatus;

          if (Object.keys(fieldsToUpdate).length === 0) {
            return order;
          }

          const updateResult = await manager.update(
            Order,
            { id, status: oldStatus },
            fieldsToUpdate,
          );

          if (!updateResult.affected) {
            throw new ConflictException(
              'O pedido foi alterado por outra operação concorrente.',
            );
          }

          Object.assign(order, fieldsToUpdate);
          return order;
        }

        const allowedTargets = ALLOWED_STATUS_TRANSITIONS[oldStatus] ?? [];
        if (!allowedTargets.includes(newStatus)) {
          throw new ConflictException(
            `Transição de status inválida de ${oldStatus} para ${newStatus}.`,
          );
        }

        const isCancellingOrRefundingPaidOrder =
          oldStatus === OrderStatus.PAID &&
          [OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(newStatus);

        const needsToReturnStock =
          [OrderStatus.PENDING, OrderStatus.PAID].includes(oldStatus) &&
          [
            OrderStatus.CANCELLED,
            OrderStatus.EXPIRED,
            OrderStatus.FAILED,
            OrderStatus.REFUNDED,
          ].includes(newStatus);

        if (isCancellingOrRefundingPaidOrder) {
          // Bloqueia cancelamento/reembolso se houver ingressos já utilizados.
          const usedTicketsCount = await manager.count(Ticket, {
            where: {
              user: { id: order.userId },
              ticketType: { id: order.ticketTypeId },
              status: TicketStatus.USED,
            },
          });

          if (usedTicketsCount > 0) {
            throw new ConflictException(
              'Não é possível cancelar ou reembolsar um pedido com ingressos já utilizados.',
            );
          }
        }

        // UPDATE condicional garante atomicidade contra transições concorrentes.
        const updateResult = await manager.update(
          Order,
          { id, status: oldStatus },
          { ...dto, status: newStatus },
        );

        if (!updateResult.affected) {
          throw new ConflictException(
            'O pedido foi alterado por outra operação concorrente.',
          );
        }

        if (isCancellingOrRefundingPaidOrder) {
          await manager.update(
            Ticket,
            {
              user: { id: order.userId },
              ticketType: { id: order.ticketTypeId },
              status: TicketStatus.VALID,
            },
            { status: TicketStatus.CANCELLED },
          );
        }

        if (needsToReturnStock) {
          await this.ticketTypesRepository.incrementStock(
            order.ticketTypeId,
            order.quantity,
            manager,
          );
        }

        Object.assign(order, dto, { status: newStatus });
        return order;
      });

      return OrderMapper.toResponse(savedOrder);
    } catch (error: unknown) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      const errorMessage =
        error instanceof Error ? error.stack : 'Sem stack trace disponível';
      this.logger.error(`Erro ao atualizar pedido ID=${id}`, errorMessage);

      throw new InternalServerErrorException(
        'Erro interno ao atualizar o pedido.',
      );
    }
  }
}
