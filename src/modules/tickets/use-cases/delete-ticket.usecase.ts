import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';

@Injectable()
export class DeleteTicketUseCase {
  private readonly logger = new Logger(DeleteTicketUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(id: string, userId: string, role: UserRole): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let ticketTypeId: string;
    let eventId: string | undefined;

    try {
      const ticket = await queryRunner.manager.findOne(Ticket, {
        where: { id },
        relations: ['ticketType', 'ticketType.event', 'user'],
      });

      if (!ticket) {
        throw new NotFoundException('Ingresso não encontrado para exclusão.');
      }

      const isOwner = ticket.user?.id === userId;
      const isOrganizer = ticket.ticketType?.event?.organizerId === userId;

      if (role !== UserRole.ADMIN && !isOwner && !isOrganizer) {
        throw new ForbiddenException(
          'Você não tem permissão para excluir este ingresso.',
        );
      }

      if (ticket.status === TicketStatus.CANCELLED) {
        throw new BadRequestException(
          'Este ingresso já encontra-se cancelado.',
        );
      }

      if (ticket.status === TicketStatus.USED) {
        throw new BadRequestException(
          'Não é possível cancelar ou excluir um ingresso que já foi utilizado.',
        );
      }

      // Transição condicional atômica evita dupla devolução de estoque em concorrência
      const updateResult = await queryRunner.manager.update(
        Ticket,
        { id, status: TicketStatus.VALID },
        { status: TicketStatus.CANCELLED },
      );

      if (!updateResult.affected) {
        throw new ConflictException(
          'Este ingresso já foi cancelado ou utilizado.',
        );
      }

      ticketTypeId = ticket.ticketType.id;
      eventId = ticket.ticketType.event?.id;

      await this.ticketTypesRepository.incrementStock(
        ticketTypeId,
        1,
        queryRunner.manager,
      );

      await queryRunner.commitTransaction();
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();

      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }

      const errorMessage =
        error instanceof Error ? error.message : 'Erro desconhecido';
      const errorStack =
        error instanceof Error ? error.stack : 'Sem stack trace';

      this.logger.error(
        `Erro ao remover o ingresso ${id}: ${errorMessage}`,
        errorStack,
      );

      throw new InternalServerErrorException(
        'Falha interna ao tentar cancelar e remover o ingresso.',
      );
    } finally {
      await queryRunner.release();
    }

    const listPattern = eventId
      ? TICKET_TYPE_CACHE_KEYS.listByEventPattern(eventId)
      : TICKET_TYPE_CACHE_KEYS.allListsPattern;

    const invalidationPromises: Promise<unknown>[] = [
      this.cacheService.del(TICKET_TYPE_CACHE_KEYS.byId(ticketTypeId)),
      this.cacheService.delByPattern(listPattern),
      this.cacheService.delByPattern('events:list:*'),
    ];

    if (eventId) {
      invalidationPromises.push(this.cacheService.del(`events:id:${eventId}`));
    }

    try {
      await Promise.all(invalidationPromises);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Erro desconhecido';
      this.logger.warn(
        `Falha ao invalidar cache após cancelamento do ingresso ${id}: ${errorMessage}`,
      );
    }
  }
}
