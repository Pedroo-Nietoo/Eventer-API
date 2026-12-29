import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TicketTypeMapper } from '@ticket-types/mappers/ticket-type.mapper';
import { TicketTypeResponseDto } from '@ticket-types/dto/ticket-type-response.dto';
import { CreateTicketTypeDto } from '@ticket-types/dto/create-ticket-type.dto';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { DatabaseError } from '@common/interfaces/database-error.interface';
import { CacheService } from '@infra/redis/services/cache.service';
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';
import { Event } from '@events/entities/event.entity';
import { UserRole } from '@common/enums/role.enum';

@Injectable()
export class CreateTicketTypeUseCase {
  private readonly logger = new Logger(CreateTicketTypeUseCase.name);

  constructor(
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(
    dto: CreateTicketTypeDto,
    userId: string,
    userRole: UserRole,
  ): Promise<TicketTypeResponseDto> {
    const event = await this.ticketTypesRepository.manager.findOne(Event, {
      where: { id: dto.eventId },
    });

    if (!event) {
      throw new NotFoundException(
        'O evento informado não existe na base de dados.',
      );
    }

    if (event.organizerId !== userId && userRole !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Você não tem permissão para criar lotes neste evento.',
      );
    }

    const ticketType = this.ticketTypesRepository.create({
      ...dto,
      availableQuantity: dto.totalQuantity,
      event: { id: dto.eventId },
    });

    try {
      const saved = await this.ticketTypesRepository.save(ticketType);

      await Promise.all([
        this.cacheService.delByPattern(
          TICKET_TYPE_CACHE_KEYS.listByEventPattern(event.id),
        ),
        this.cacheService.del(`events:id:${event.id}`),
        this.cacheService.del(`events:slug:${event.slug}`),
        this.cacheService.delByPattern('events:list:*'),
      ]);

      return TicketTypeMapper.toResponse(saved);
    } catch (error: unknown) {
      const dbError = error as DatabaseError;
      const message = dbError.message || 'Erro desconhecido';
      const stack = dbError.stack || 'Sem stack trace';

      this.logger.error(`Erro ao criar tipo de ingresso: ${message}`, stack);

      throw new InternalServerErrorException(
        'Ocorreu um erro interno ao criar o lote de ingressos.',
      );
    }
  }
}
