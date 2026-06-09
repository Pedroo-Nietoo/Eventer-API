import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateTicketDto } from '@tickets/dto/create-ticket.dto';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import { TicketResponseDto } from '@tickets/dto/ticket-response.dto';
import { DispatchTicketEmailUseCase } from './dispatch-ticket-email.usecase';
import { GenerateTicketTokenService } from '@services/generate-ticket-token.service';
import { DatabaseError } from '@common/interfaces/database-error.interface';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';

@Injectable()
export class CreateTicketUseCase {
  private readonly logger = new Logger(CreateTicketUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly generateTicketTokenService: GenerateTicketTokenService,
    private readonly dispatchTicketEmailUseCase: DispatchTicketEmailUseCase,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly cacheService: CacheService,
  ) {}

  async execute(
    dto: CreateTicketDto,
    userId: string,
    quantity: number = 1,
    attendees: string[] = [],
    issuerId?: string,
    issuerRole?: UserRole,
  ): Promise<TicketResponseDto[]> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let savedTickets: Ticket[] = [];
    const tokensMapping: {
      ticketId: string;
      token: string;
      attendeeName: string;
    }[] = [];

    try {
      const ticketType = await queryRunner.manager.findOne(TicketType, {
        where: { id: dto.ticketTypeId },
        relations: { event: true },
        select: {
          id: true,
          price: true,
          event: { id: true, organizerId: true, slug: true },
        },
      });

      if (!ticketType) {
        throw new NotFoundException(
          'O lote de ingressos informado não existe.',
        );
      }

      await this.ticketTypesRepository.decrementStock(
        dto.ticketTypeId,
        quantity,
        queryRunner.manager,
      );

      if (dto.eventId !== ticketType.event.id) {
        throw new BadRequestException(
          'O evento informado não corresponde ao lote de ingressos selecionado.',
        );
      }

      if (issuerId && issuerRole !== UserRole.ADMIN) {
        if (ticketType.event.organizerId !== issuerId) {
          throw new ForbiddenException(
            'Você não tem permissão para emitir ingressos avulsos para este evento.',
          );
        }
      }

      const ticketsToCreate: Ticket[] = [];

      for (let i = 0; i < quantity; i++) {
        const generated = this.generateTicketTokenService.execute();
        const attendeeName = attendees[i] || 'Não Informado';

        tokensMapping.push({
          ticketId: generated.ticketId,
          token: generated.token,
          attendeeName,
        });

        ticketsToCreate.push(
          queryRunner.manager.create(Ticket, {
            id: generated.ticketId,
            qrCode: generated.token,
            status: TicketStatus.VALID,
            purchasePrice: ticketType.price,
            user: { id: userId },
            ticketType: { id: dto.ticketTypeId },
            attendeeName,
          }),
        );
      }

      savedTickets = await queryRunner.manager.save(ticketsToCreate);

      await queryRunner.commitTransaction();

      await Promise.all([
        this.cacheService.del(`ticket-types:id:${dto.ticketTypeId}`),
        this.cacheService.delByPattern('ticket-types:list:*'),
        this.cacheService.del(`events:id:${ticketType.event.id}`),
        this.cacheService.delByPattern('events:list:*'),
      ]);
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();

      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }

      const dbError = error as DatabaseError;

      if (dbError?.code === '23503') {
        throw new NotFoundException('A conta de usuário informada é inválida.');
      }

      if (dbError?.code === '23505') {
        throw new BadRequestException(
          'Já existe um registro com este QR Code.',
        );
      }

      this.logger.error(
        `Falha inesperada ao criar lote de ingressos: ${dbError?.message}`,
        dbError?.stack,
      );

      throw new InternalServerErrorException(
        'Ocorreu um erro interno ao processar a emissão do ingresso.',
      );
    } finally {
      await queryRunner.release();
    }

    await this.dispatchTicketEmailUseCase.execute(tokensMapping);

    return savedTickets.map((ticket) => TicketMapper.toResponse(ticket));
  }
}
