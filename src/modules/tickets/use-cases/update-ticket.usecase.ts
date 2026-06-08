import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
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

    let eventIdToInvalidate: string | undefined;
    const ticketTypesToInvalidate = new Set<string>();

    try {
      const ticket = await queryRunner.manager.findOne(Ticket, {
        where: { id },
        relations: ['ticketType', 'ticketType.event', 'user'],
      });

      if (!ticket) {
        throw new NotFoundException(
          'Ingresso não encontrado para atualização.',
        );
      }

      eventIdToInvalidate = ticket.ticketType?.event?.id;
      ticketTypesToInvalidate.add(ticket.ticketType.id);

      const isOwner = ticket.user?.id === userId;
      const isOrganizer = ticket.ticketType?.event?.organizerId === userId;

      if (role !== UserRole.ADMIN && !isOwner && !isOrganizer) {
        throw new ForbiddenException(
          'Você não tem permissão para alterar este ingresso.',
        );
      }

      if (
        dto.status === TicketStatus.CANCELLED &&
        ticket.status !== TicketStatus.CANCELLED
      ) {
        await this.ticketTypesRepository.incrementStock(
          ticket.ticketType.id,
          1,
          queryRunner.manager,
        );
      }

      if (
        ticket.status === TicketStatus.CANCELLED &&
        dto.status === TicketStatus.VALID
      ) {
        await this.ticketTypesRepository.decrementStock(
          ticket.ticketType.id,
          1,
          queryRunner.manager,
        );
      }

      if (dto.ticketTypeId && dto.ticketTypeId !== ticket.ticketType.id) {
        if (ticket.status !== TicketStatus.CANCELLED) {
          await this.ticketTypesRepository.incrementStock(
            ticket.ticketType.id,
            1,
            queryRunner.manager,
          );
        }

        const newTicketType = await queryRunner.manager.findOne(TicketType, {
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
            queryRunner.manager,
          );
        }

        ticket.ticketType = { id: dto.ticketTypeId } as TicketType;
        ticket.purchasePrice = newTicketType.price;
      }

      if (dto.status) ticket.status = dto.status;

      await queryRunner.manager.save(ticket);

      const updatedTicket = await queryRunner.manager.findOne(Ticket, {
        where: { id },
        relations: { user: true, ticketType: { event: true } },
      });

      if (!updatedTicket) {
        throw new NotFoundException(
          'Ingresso não encontrado após atualização.',
        );
      }

      await queryRunner.commitTransaction();

      const invalidationPromises = Array.from(ticketTypesToInvalidate).map(
        (ttId) => this.cacheService.del(`ticket-types:id:${ttId}`),
      );
      invalidationPromises.push(
        this.cacheService.delByPattern('ticket-types:list:*'),
        this.cacheService.del(`events:id:${eventIdToInvalidate}`),
        this.cacheService.delByPattern('events:list:*'),
      );
      await Promise.all(invalidationPromises);

      return TicketMapper.toResponse(updatedTicket);
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();

      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }

      const message =
        error instanceof Error ? error.message : 'Erro desconhecido';
      const stack = error instanceof Error ? error.stack : 'Sem stack trace';

      this.logger.error(
        `Erro ao atualizar o ingresso ${id}: ${message}`,
        stack,
      );
      throw new InternalServerErrorException(
        'Falha ao atualizar os dados do ingresso.',
      );
    } finally {
      await queryRunner.release();
    }
  }
}
