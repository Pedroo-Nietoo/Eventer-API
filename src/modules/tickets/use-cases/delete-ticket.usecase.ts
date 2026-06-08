import {
  BadRequestException,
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

@Injectable()
export class DeleteTicketUseCase {
  private readonly logger = new Logger(DeleteTicketUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(id: string, userId: string, role: UserRole): Promise<void> {
    const ticketRepo = this.dataSource.getRepository(Ticket);

    const ticket = await ticketRepo.findOne({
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
      throw new BadRequestException('Este ingresso já encontra-se cancelado.');
    }

    if (ticket.status === TicketStatus.USED) {
      throw new BadRequestException(
        'Não é possível cancelar ou excluir um ingresso que já foi utilizado.',
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await this.ticketTypesRepository.incrementStock(
        ticket.ticketType.id,
        1,
        queryRunner.manager,
      );

      await queryRunner.manager.update(
        Ticket,
        { id },
        { status: TicketStatus.CANCELLED },
      );

      await queryRunner.commitTransaction();

      await Promise.all([
        this.cacheService.del(`ticket-types:id:${ticket.ticketType.id}`),
        this.cacheService.delByPattern('ticket-types:list:*'),
        this.cacheService.del(`events:id:${ticket.ticketType.event?.id}`),
        this.cacheService.delByPattern('events:list:*'),
      ]);
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();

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
  }
}
