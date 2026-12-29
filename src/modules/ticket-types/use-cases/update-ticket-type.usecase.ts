import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TicketTypeResponseDto } from '@ticket-types/dto/ticket-type-response.dto';
import { UpdateTicketTypeDto } from '@ticket-types/dto/update-ticket-type.dto';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { TicketTypeMapper } from '@ticket-types/mappers/ticket-type.mapper';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { CacheService } from '@infra/redis/services/cache.service';
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';
import { UserRole } from '@common/enums/role.enum';

@Injectable()
export class UpdateTicketTypeUseCase {
  constructor(
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(
    id: string,
    dto: UpdateTicketTypeDto,
    userId: string,
    userRole: UserRole,
  ): Promise<TicketTypeResponseDto> {
    const response = await this.ticketTypesRepository.manager.transaction(
      async (manager) => {
        const ticketType = await manager
          .createQueryBuilder(TicketType, 'ticketType')
          .innerJoinAndSelect('ticketType.event', 'event')
          .where('ticketType.id = :id', { id })
          .setLock('pessimistic_write')
          .getOne();

        this.validateTicketTypeExists(ticketType);
        this.validatePermission(ticketType, userId, userRole);
        this.updateStockIfNecessary(ticketType, dto);

        const updateData = { ...dto };
        delete updateData.totalQuantity;

        Object.assign(ticketType, updateData);

        const updatedEntity = await manager.save(ticketType);

        return TicketTypeMapper.toResponse(updatedEntity);
      },
    );

    await this.invalidateCache(id, response.event?.id);

    return response;
  }

  private validateTicketTypeExists(
    ticketType: TicketType | null,
  ): asserts ticketType is TicketType {
    if (!ticketType) {
      throw new NotFoundException('Tipo de ingresso não encontrado.');
    }
  }

  private validatePermission(
    ticketType: TicketType,
    userId: string,
    userRole: UserRole,
  ): void {
    if (
      ticketType.event.organizerId !== userId &&
      userRole !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Você não tem permissão para editar este lote.',
      );
    }
  }

  private updateStockIfNecessary(
    ticketType: TicketType,
    dto: UpdateTicketTypeDto,
  ): void {
    const newTotalQuantity = dto.totalQuantity;

    if (
      newTotalQuantity === undefined ||
      newTotalQuantity === ticketType.totalQuantity
    ) {
      return;
    }

    const ticketsSold = ticketType.totalQuantity - ticketType.availableQuantity;

    if (newTotalQuantity < ticketsSold) {
      throw new BadRequestException(
        `A nova quantidade total não pode ser menor do que o número de ingressos já vendidos (${ticketsSold}).`,
      );
    }

    const difference = newTotalQuantity - ticketType.totalQuantity;

    ticketType.availableQuantity += difference;
    ticketType.totalQuantity = newTotalQuantity;
  }

  private async invalidateCache(
    ticketTypeId: string,
    eventId?: string,
  ): Promise<void> {
    const listPattern = eventId
      ? TICKET_TYPE_CACHE_KEYS.listByEventPattern(eventId)
      : TICKET_TYPE_CACHE_KEYS.allListsPattern;

    await Promise.all([
      this.cacheService.del(TICKET_TYPE_CACHE_KEYS.byId(ticketTypeId)),
      this.cacheService.delByPattern(listPattern),
      this.cacheService.del(`events:id:${eventId}`),
      this.cacheService.delByPattern('events:list:*'),
    ]);
  }
}
