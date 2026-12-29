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

      await this.processStatusStockChanges(ticket, dto, queryRunner.manager);
      await this.processTicketTypeChanges(
        ticket,
        dto,
        queryRunner.manager,
        ticketTypesToInvalidate,
      );

      if (dto.status) {
        ticket.status = dto.status;
      }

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

  private async processStatusStockChanges(
    ticket: Ticket,
    dto: UpdateTicketDto,
    manager: EntityManager,
  ): Promise<void> {
    if (!dto.status || dto.status === ticket.status) return;

    if (ticket.status === TicketStatus.USED) {
      throw new ConflictException(
        'Não é possível alterar o status de um ingresso já utilizado.',
      );
    }

    if (dto.status === TicketStatus.CANCELLED) {
      await this.ticketTypesRepository.incrementStock(
        ticket.ticketType.id,
        1,
        manager,
      );
    } else if (
      ticket.status === TicketStatus.CANCELLED &&
      dto.status === TicketStatus.VALID
    ) {
      await this.ticketTypesRepository.decrementStock(
        ticket.ticketType.id,
        1,
        manager,
      );
    }
  }

  private async processTicketTypeChanges(
    ticket: Ticket,
    dto: UpdateTicketDto,
    manager: EntityManager,
    ticketTypesToInvalidate: Set<string>,
  ): Promise<void> {
    if (!dto.ticketTypeId || dto.ticketTypeId === ticket.ticketType.id) return;

    if (ticket.status === TicketStatus.USED) {
      throw new ConflictException(
        'Não é possível alterar o lote de um ingresso já utilizado.',
      );
    }

    if (ticket.status !== TicketStatus.CANCELLED) {
      await this.ticketTypesRepository.incrementStock(
        ticket.ticketType.id,
        1,
        manager,
      );
    }

    const newTicketType = await manager.findOne(TicketType, {
      where: { id: dto.ticketTypeId },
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

    const targetStatus = dto.status || ticket.status;
    if (targetStatus !== TicketStatus.CANCELLED) {
      await this.ticketTypesRepository.decrementStock(
        dto.ticketTypeId,
        1,
        manager,
      );
    }

    ticket.ticketType = { id: dto.ticketTypeId } as TicketType;
    ticket.purchasePrice = newTicketType.price;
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
    const invalidationPromises = Array.from(ticketTypesToInvalidate).map(
      (ttId) => this.cacheService.del(`ticket-types:id:${ttId}`),
    );

    invalidationPromises.push(
      this.cacheService.delByPattern('ticket-types:list:*'),
      this.cacheService.delByPattern('events:list:*'),
    );

    if (eventId) {
      invalidationPromises.push(this.cacheService.del(`events:id:${eventId}`));
    }

    await Promise.all(invalidationPromises);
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
