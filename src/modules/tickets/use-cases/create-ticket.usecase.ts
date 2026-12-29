import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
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
import { TICKET_TYPE_CACHE_KEYS } from '@ticket-types/constants/ticket-type-cache.keys';

export interface TicketEmailPayload {
  ticketId: string;
  token: string;
  attendeeName: string;
}

export interface CreateTicketOptions {
  /** Pula o decremento de estoque quando o pedido já reservou as unidades. */
  skipStockDecrement?: boolean;
  /** EntityManager de uma transação externa controlada pelo caller. */
  manager?: EntityManager;
  /** Adia invalidação de cache e envio de e-mail para após o commit externo. */
  deferSideEffects?: boolean;
}

export interface CreateTicketWithinTransactionResult {
  tickets: TicketResponseDto[];
  tokensMapping: TicketEmailPayload[];
  eventId: string;
  ticketTypeId: string;
}

interface IssueTicketsResult {
  savedTickets: Ticket[];
  tokensMapping: TicketEmailPayload[];
  eventId: string;
}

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
    options: CreateTicketOptions = {},
  ): Promise<TicketResponseDto[]> {
    if (options.manager) {
      const result = await this.runWithErrorMapping(() =>
        this.issueTicketsWithManager(
          options.manager!,
          dto,
          userId,
          quantity,
          attendees,
          issuerId,
          issuerRole,
          options,
        ),
      );

      if (!options.deferSideEffects) {
        await this.dispatchPostCommitSideEffects(
          dto.ticketTypeId,
          result.eventId,
          result.tokensMapping,
        );
      }

      return result.savedTickets.map((ticket) =>
        TicketMapper.toResponse(ticket),
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let result: IssueTicketsResult;

    try {
      result = await this.runWithErrorMapping(() =>
        this.issueTicketsWithManager(
          queryRunner.manager,
          dto,
          userId,
          quantity,
          attendees,
          issuerId,
          issuerRole,
          options,
        ),
      );

      await queryRunner.commitTransaction();
    } catch (error: unknown) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    if (!options.deferSideEffects) {
      await this.dispatchPostCommitSideEffects(
        dto.ticketTypeId,
        result.eventId,
        result.tokensMapping,
      );
    }

    return result.savedTickets.map((ticket) => TicketMapper.toResponse(ticket));
  }

  /**
   * Emite ingressos participando de uma transação já aberta pelo caller.
   * Não gerencia commit/rollback/release e não dispara efeitos colaterais
   * (cache/e-mail); retorna os metadados para disparo pós-commit.
   */
  async executeWithinTransaction(
    dto: CreateTicketDto,
    userId: string,
    quantity: number,
    attendees: string[],
    manager: EntityManager,
    options: Omit<CreateTicketOptions, 'manager'> = {},
    issuerId?: string,
    issuerRole?: UserRole,
  ): Promise<CreateTicketWithinTransactionResult> {
    const result = await this.runWithErrorMapping(() =>
      this.issueTicketsWithManager(
        manager,
        dto,
        userId,
        quantity,
        attendees,
        issuerId,
        issuerRole,
        { ...options, deferSideEffects: true },
      ),
    );

    return {
      tickets: result.savedTickets.map((ticket) =>
        TicketMapper.toResponse(ticket),
      ),
      tokensMapping: result.tokensMapping,
      eventId: result.eventId,
      ticketTypeId: dto.ticketTypeId,
    };
  }

  /**
   * Executa invalidação de cache e enfileiramento de e-mails após o commit.
   */
  async dispatchPostCommitSideEffects(
    ticketTypeId: string,
    eventId: string,
    tokensMapping: TicketEmailPayload[],
  ): Promise<void> {
    try {
      await Promise.all([
        this.cacheService.del(TICKET_TYPE_CACHE_KEYS.byId(ticketTypeId)),
        this.cacheService.delByPattern(
          TICKET_TYPE_CACHE_KEYS.listByEventPattern(eventId),
        ),
        this.cacheService.del(`events:id:${eventId}`),
        this.cacheService.delByPattern('events:list:*'),
      ]);
    } catch (cacheError) {
      this.logger.warn(
        `Falha ao invalidar cache após emissão de ingressos (lote ${ticketTypeId}):`,
        cacheError,
      );
    }

    await this.dispatchTicketEmailUseCase.execute(tokensMapping);
  }

  private async issueTicketsWithManager(
    manager: EntityManager,
    dto: CreateTicketDto,
    userId: string,
    quantity: number,
    attendees: string[],
    issuerId: string | undefined,
    issuerRole: UserRole | undefined,
    options: CreateTicketOptions,
  ): Promise<IssueTicketsResult> {
    const ticketType = await manager.findOne(TicketType, {
      where: { id: dto.ticketTypeId },
      relations: { event: true },
      select: {
        id: true,
        price: true,
        event: { id: true, organizerId: true, slug: true },
      },
    });

    if (!ticketType) {
      throw new NotFoundException('O lote de ingressos informado não existe.');
    }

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

    if (!options.skipStockDecrement) {
      await this.ticketTypesRepository.decrementStock(
        dto.ticketTypeId,
        quantity,
        manager,
      );
    }

    const ticketsToCreate: Ticket[] = [];
    const tokensMapping: TicketEmailPayload[] = [];

    for (let i = 0; i < quantity; i++) {
      const generated = this.generateTicketTokenService.execute();
      const attendeeName = attendees[i] || 'Não Informado';

      tokensMapping.push({
        ticketId: generated.ticketId,
        token: generated.token,
        attendeeName,
      });

      ticketsToCreate.push(
        manager.create(Ticket, {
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

    const savedTickets = await manager.save(ticketsToCreate);

    return {
      savedTickets,
      tokensMapping,
      eventId: ticketType.event.id,
    };
  }

  private async runWithErrorMapping<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error: unknown) {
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
    }
  }
}
