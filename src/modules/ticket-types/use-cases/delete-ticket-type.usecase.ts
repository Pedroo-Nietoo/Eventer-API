import { CacheService } from '@infra/redis/services/cache.service';
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { UserRole } from '@common/enums/role.enum';

@Injectable()
export class DeleteTicketTypeUseCase {
  constructor(
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(id: string, userId: string, userRole: UserRole): Promise<void> {
    const ticketType = await this.ticketTypesRepository.manager.findOne(
      TicketType,
      {
        where: { id },
        relations: { event: true },
      },
    );

    if (!ticketType) {
      throw new NotFoundException(
        'Tipo de ingresso não encontrado para exclusão.',
      );
    }

    if (
      ticketType.event.organizerId !== userId &&
      userRole !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Você não tem permissão para excluir este lote.',
      );
    }

    const ticketsSold = ticketType.totalQuantity - ticketType.availableQuantity;

    if (ticketsSold > 0) {
      throw new BadRequestException(
        `Não é possível excluir este lote pois já existem(m) ${ticketsSold} ingresso(s) vendido(s). ` +
          `Para interromper as vendas, sugerimos editar a quantidade disponível para zero.`,
      );
    }

    const result = await this.ticketTypesRepository.softDelete(id);

    if (result.affected === 0) {
      throw new NotFoundException(
        'Erro ao tentar processar a exclusão do lote.',
      );
    }

    await Promise.all([
      this.cacheService.del(TICKET_TYPE_CACHE_KEYS.byId(id)),
      this.cacheService.delByPattern(
        TICKET_TYPE_CACHE_KEYS.listByEventPattern(ticketType.event.id),
      ),
      this.cacheService.del(`events:id:${ticketType.event.id}`),
      this.cacheService.del(`events:slug:${ticketType.event.slug}`),
      this.cacheService.delByPattern('events:list:*'),
    ]);
  }
}
