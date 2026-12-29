import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UpdateTicketDto } from '@tickets/dto/update-ticket.dto';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import { TicketResponseDto } from '@tickets/dto/ticket-response.dto';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';

@Injectable()
export class UpdateTicketUseCase {
  private readonly logger = new Logger(UpdateTicketUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(
    id: string,
    dto: UpdateTicketDto,
    userId: string,
    role: UserRole,
  ): Promise<TicketResponseDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const ticketTypesToInvalidate = new Set<string>();
    let eventIdToInvalidate: string | undefined;
    let updatedTicket: Ticket;

    try {
      const ticket = await this.getTicketOrThrow(queryRunner.manager, id);

      eventIdToInvalidate = ticket.ticketType?.event?.id;
      ticketTypesToInvalidate.add(ticket.ticketType.id);

      this.ensureHasPermission(ticket, userId, role);

      await this.applyTicketUpdates(
        ticket,
        dto,
        queryRunner.manager,
        ticketTypesToInvalidate,
      );

      await queryRunner.manager.save(ticket);

      updatedTicket = await this.getUpdatedTicketOrThrow(
        queryRunner.manager,
        id,
      );

      await queryRunner.commitTransaction();
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();
      this.handleTransactionError(error, id);
    } finally {
      await queryRunner.release();
    }

    await this.invalidateCaches(ticketTypesToInvalidate, eventIdToInvalidate);

    return TicketMapper.toResponse(updatedTicket);
  }

  private async getTicketOrThrow(
    manager: EntityManager,
    id: string,
  ): Promise<Ticket> {
    // Bloqueia apenas a linha de tickets para evitar erro de FOR UPDATE em outer joins no PostgreSQL
    const lockedTicket = await manager.findOne(Ticket, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });

    if (!lockedTicket) {
      throw new NotFoundException('Ingresso não encontrado para atualização.');
    }

    const ticket = await manager.findOne(Ticket, {
      where: { id },
      relations: ['ticketType', 'ticketType.event', 'user'],
    });

    if (!ticket) {
      throw new NotFoundException('Ingresso não encontrado para atualização.');
    }

    return ticket;
  }

  private ensureHasPermission(
    ticket: Ticket,
    userId: string,
    role: UserRole,
  ): void {
    const isOrganizer = ticket.ticketType?.event?.organizerId === userId;

    // Apenas ADMIN ou organizador do evento podem alterar status ou lote do ingresso
    if (role !== UserRole.ADMIN && !isOrganizer) {
      throw new ForbiddenException(
        'Apenas administradores ou o organizador do evento podem alterar este ingresso.',
      );
    }
  }

  private async applyTicketUpdates(
    ticket: Ticket,
    dto: UpdateTicketDto,
    manager: EntityManager,
    ticketTypesToInvalidate: Set<string>,
  ): Promise<void> {
    const oldStatus = ticket.status;
    const newStatus = dto.status ?? oldStatus;
    const oldTicketTypeId = ticket.ticketType.id;
    const newTicketTypeId = dto.ticketTypeId ?? oldTicketTypeId;
    const statusChanged = newStatus !== oldStatus;
    const ticketTypeChanged = newTicketTypeId !== oldTicketTypeId;

    if (
      oldStatus === TicketStatus.USED &&
      (statusChanged || ticketTypeChanged)
    ) {
      throw new ConflictException(
        'Não é possível alterar o status ou o lote de um ingresso já utilizado.',
      );
    }

    if (
      oldStatus === TicketStatus.CANCELLED &&
      newStatus === TicketStatus.USED
    ) {
      throw new ConflictException(
        'Não é possível marcar um ingresso cancelado como utilizado.',
      );
    }

    if (ticketTypeChanged) {
      const newTicketType = await manager.findOne(TicketType, {
        where: { id: newTicketTypeId },
        relations: ['event'],
      });

      if (!newTicketType) {
        throw new NotFoundException(
          'O novo tipo de ingresso informado não existe.',
        );
      }

      if (newTicketType.event.id !== ticket.ticketType.event.id) {
        throw new BadRequestException(
          'Não é possível transferir um ingresso para um evento diferente.',
        );
      }

      ticketTypesToInvalidate.add(newTicketType.id);
      ticket.ticketType = { id: newTicketTypeId } as TicketType;
      ticket.purchasePrice = newTicketType.price;
    }

    // Ajuste unificado de estoque considerando (oldStatus, oldTicketTypeId) -> (newStatus, newTicketTypeId)
    const oldHoldsStock = oldStatus !== TicketStatus.CANCELLED;
    const newHoldsStock = newStatus !== TicketStatus.CANCELLED;

    if (oldHoldsStock && (ticketTypeChanged || !newHoldsStock)) {
      await this.ticketTypesRepository.incrementStock(
        oldTicketTypeId,
        1,
        manager,
      );
    }

    if (newHoldsStock && (ticketTypeChanged || !oldHoldsStock)) {
      await this.ticketTypesRepository.decrementStock(
        newTicketTypeId,
        1,
        manager,
      );
    }

    if (statusChanged) {
      ticket.status = newStatus;
    }
  }

  private async getUpdatedTicketOrThrow(
    manager: EntityManager,
    id: string,
  ): Promise<Ticket> {
    const ticket = await manager.findOne(Ticket, {
      where: { id },
      relations: { user: true, ticketType: { event: true } },
    });

    if (!ticket) {
      throw new NotFoundException('Ingresso não encontrado após atualização.');
    }

    return ticket;
  }

  private async invalidateCaches(
    ticketTypesToInvalidate: Set<string>,
    eventId?: string,
  ): Promise<void> {
    const listPattern = eventId
      ? TICKET_TYPE_CACHE_KEYS.listByEventPattern(eventId)
      : TICKET_TYPE_CACHE_KEYS.allListsPattern;

    const invalidationPromises = Array.from(ticketTypesToInvalidate).map(
      (ttId) => this.cacheService.del(TICKET_TYPE_CACHE_KEYS.byId(ttId)),
    );

    invalidationPromises.push(
      this.cacheService.delByPattern(listPattern),
      this.cacheService.delByPattern('events:list:*'),
    );

    if (eventId) {
      invalidationPromises.push(this.cacheService.del(`events:id:${eventId}`));
    }

    try {
      await Promise.all(invalidationPromises);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erro desconhecido';
      this.logger.warn(
        `Falha ao invalidar cache após atualização de ingresso: ${message}`,
      );
    }
  }

  private handleTransactionError(error: unknown, id: string): never {
    if (
      error instanceof NotFoundException ||
      error instanceof BadRequestException ||
      error instanceof ConflictException ||
      error instanceof ForbiddenException
    ) {
      throw error;
    }

    const message =
      error instanceof Error ? error.message : 'Erro desconhecido';
    const stack = error instanceof Error ? error.stack : 'Sem stack trace';

    this.logger.error(`Erro ao atualizar o ingresso ${id}: ${message}`, stack);
    throw new InternalServerErrorException(
      'Falha ao atualizar os dados do ingresso.',
    );
  }
}
