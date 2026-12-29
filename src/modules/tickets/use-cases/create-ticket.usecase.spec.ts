import { Test, TestingModule } from '@nestjs/testing';
import { CreateTicketUseCase } from './create-ticket.usecase';
import { DataSource, EntityManager } from 'typeorm';
import { GenerateTicketTokenService } from '@services/generate-ticket-token.service';
import { DispatchTicketEmailUseCase } from './dispatch-ticket-email.usecase';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';

describe('CreateTicketUseCase', () => {
  let useCase: CreateTicketUseCase;
  let loggerWarnSpy: jest.SpyInstance;

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  const mockGenerateTicketTokenService = {
    execute: jest.fn(),
  };

  const mockDispatchTicketEmailUseCase = {
    execute: jest.fn(),
  };

  const mockTicketTypesRepo = {
    decrementStock: jest.fn(),
  };

  const mockCacheService = {
    del: jest.fn(),
    delByPattern: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateTicketUseCase,
        { provide: DataSource, useValue: mockDataSource },
        {
          provide: GenerateTicketTokenService,
          useValue: mockGenerateTicketTokenService,
        },
        {
          provide: DispatchTicketEmailUseCase,
          useValue: mockDispatchTicketEmailUseCase,
        },
        { provide: TicketTypesRepository, useValue: mockTicketTypesRepo },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();

    useCase = module.get<CreateTicketUseCase>(CreateTicketUseCase);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    loggerWarnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const userId = 'user-1';
  const dto = { ticketTypeId: 'type-1', eventId: 'event-1' };
  const attendees = ['João Silva'];
  const mockTicketType = {
    id: 'type-1',
    price: 100,
    event: { id: 'event-1', organizerId: 'user-1' },
  };

  describe('execute', () => {
    it('deve emitir ingressos nominais com sucesso, decrementar estoque e disparar e-mails/cache após commit', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });
      mockQueryRunner.manager.create.mockImplementation(
        (_entity, data) => data,
      );

      const mockSavedTickets = [
        { id: 't-1', qrCode: 'token-1', attendeeName: 'João Silva' },
      ];
      mockQueryRunner.manager.save.mockResolvedValueOnce(mockSavedTickets);
      mockDispatchTicketEmailUseCase.execute.mockResolvedValue(undefined);

      const mapperSpy = jest
        .spyOn(TicketMapper, 'toResponse')
        .mockImplementation((ticket: any) => ({ id: ticket.id }) as any);

      const result = await useCase.execute(
        dto,
        userId,
        1,
        attendees,
        userId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockDispatchTicketEmailUseCase.execute).toHaveBeenCalledWith([
        { ticketId: 't-1', token: 'token-1', attendeeName: 'João Silva' },
      ]);
      expect(mockCacheService.del).toHaveBeenCalledWith('ticket-types:id:type-1');
      expect(mockCacheService.del).toHaveBeenCalledWith('events:id:event-1');
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:event-1:*',
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'events:list:*',
      );
      expect(result).toHaveLength(1);

      mapperSpy.mockRestore();
    });

    it('não deve fazer rollback da transação se a invalidação de cache falhar após o commit', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });
      mockQueryRunner.manager.create.mockImplementation(
        (_entity, data) => data,
      );
      mockQueryRunner.manager.save.mockResolvedValueOnce([
        { id: 't-1', qrCode: 'token-1', attendeeName: 'João Silva' },
      ]);
      mockCacheService.del.mockRejectedValueOnce(new Error('Redis down'));
      mockDispatchTicketEmailUseCase.execute.mockResolvedValueOnce(undefined);

      const result = await useCase.execute(
        dto,
        userId,
        1,
        attendees,
        userId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Falha ao invalidar cache'),
        expect.any(Error),
      );
      expect(mockDispatchTicketEmailUseCase.execute).toHaveBeenCalledTimes(1);
      expect(result).toHaveLength(1);
    });

    it('deve pular decrementStock quando skipStockDecrement=true', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });
      mockQueryRunner.manager.create.mockImplementation(
        (_entity, data) => data,
      );
      mockQueryRunner.manager.save.mockResolvedValueOnce([
        { id: 't-1', qrCode: 'token-1', attendeeName: 'João Silva' },
      ]);

      await useCase.execute(dto, userId, 1, attendees, undefined, undefined, {
        skipStockDecrement: true,
      });

      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
    });

    it('deve reutilizar manager externo sem abrir transação nem disparar side effects quando deferSideEffects=true', async () => {
      const externalManager = {
        findOne: jest.fn().mockResolvedValueOnce(mockTicketType),
        create: jest.fn((_entity, data) => data),
        save: jest.fn().mockResolvedValueOnce([{ id: 't-1' }]),
      } as unknown as EntityManager;

      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });

      await useCase.execute(dto, userId, 1, attendees, undefined, undefined, {
        manager: externalManager,
        skipStockDecrement: true,
        deferSideEffects: true,
      });

      expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockCacheService.del).not.toHaveBeenCalled();
      expect(mockDispatchTicketEmailUseCase.execute).not.toHaveBeenCalled();
    });

    it('deve atribuir "Não Informado" se o array de attendees for menor que a quantity', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValue({
        ticketId: 't-x',
        token: 'token-x',
      });
      mockQueryRunner.manager.create.mockImplementation(
        (_entity, data) => data,
      );
      mockQueryRunner.manager.save.mockResolvedValueOnce([
        { id: 't-1' },
        { id: 't-2' },
      ]);

      await useCase.execute(
        dto,
        userId,
        2,
        ['João Silva'],
        userId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockQueryRunner.manager.create).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        expect.objectContaining({ attendeeName: 'João Silva' }),
      );
      expect(mockQueryRunner.manager.create).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        expect.objectContaining({ attendeeName: 'Não Informado' }),
      );
    });

    it('deve lançar ForbiddenException sem decrementar estoque se não for Admin e nem dono do evento', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...mockTicketType,
        event: { id: 'event-1', organizerId: 'outro-organizador' },
      });

      await expect(
        useCase.execute(
          dto,
          userId,
          1,
          attendees,
          userId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve permitir criação se não for dono do evento mas for ADMIN', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...mockTicketType,
        event: { id: 'event-1', organizerId: 'outro-organizador' },
      });
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'tok',
      });
      mockQueryRunner.manager.create.mockImplementation(
        (_entity, data) => data,
      );
      mockQueryRunner.manager.save.mockResolvedValueOnce([{ id: 't-1' }]);

      const result = await useCase.execute(
        dto,
        userId,
        1,
        attendees,
        userId,
        UserRole.ADMIN,
      );
      expect(result).toBeDefined();
    });

    it('deve lançar BadRequestException sem decrementar estoque se o evento do DTO não for o do lote', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      const invalidDto = { ...dto, eventId: 'event-errado' };

      await expect(useCase.execute(invalidDto, userId)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
    });

    it('deve lançar NotFoundException se o lote não existir', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

      await expect(useCase.execute(dto, userId)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
    });

    it('deve tratar erro de Unique Constraint (23505) como BadRequest', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });

      mockQueryRunner.manager.save.mockRejectedValueOnce({ code: '23505' });

      await expect(useCase.execute(dto, userId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('deve tratar erro genérico como InternalServerErrorException', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicketType);
      mockTicketTypesRepo.decrementStock.mockResolvedValueOnce(undefined);
      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });
      mockQueryRunner.manager.save.mockRejectedValueOnce(
        new Error('Fatal Error'),
      );

      await expect(useCase.execute(dto, userId)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('executeWithinTransaction', () => {
    it('deve emitir ingressos na transação externa sem decrementar estoque e retornar payload para efeitos pós-commit', async () => {
      const externalManager = {
        findOne: jest.fn().mockResolvedValueOnce(mockTicketType),
        create: jest.fn((_entity, data) => data),
        save: jest
          .fn()
          .mockResolvedValueOnce([
            { id: 't-1', qrCode: 'token-1', attendeeName: 'João Silva' },
          ]),
      } as unknown as EntityManager;

      mockGenerateTicketTokenService.execute.mockReturnValueOnce({
        ticketId: 't-1',
        token: 'token-1',
      });

      const result = await useCase.executeWithinTransaction(
        dto,
        userId,
        1,
        attendees,
        externalManager,
        { skipStockDecrement: true },
      );

      expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockCacheService.del).not.toHaveBeenCalled();
      expect(mockDispatchTicketEmailUseCase.execute).not.toHaveBeenCalled();
      expect(result.eventId).toBe('event-1');
      expect(result.ticketTypeId).toBe('type-1');
      expect(result.tokensMapping).toEqual([
        { ticketId: 't-1', token: 'token-1', attendeeName: 'João Silva' },
      ]);
      expect(result.tickets).toHaveLength(1);
    });
  });
});