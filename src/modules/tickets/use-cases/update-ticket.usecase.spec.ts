import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketUseCase } from './update-ticket.usecase';
import { DataSource } from 'typeorm';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';

describe('UpdateTicketUseCase', () => {
  let useCase: UpdateTicketUseCase;
  let warnSpy: jest.SpyInstance;

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: {
      findOne: jest.fn(),
      save: jest.fn(),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  const mockTicketTypesRepo = {
    incrementStock: jest.fn(),
    decrementStock: jest.fn(),
  };

  const mockCacheService = {
    del: jest.fn(),
    delByPattern: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateTicketUseCase,
        { provide: DataSource, useValue: mockDataSource },
        { provide: TicketTypesRepository, useValue: mockTicketTypesRepo },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();

    useCase = module.get<UpdateTicketUseCase>(UpdateTicketUseCase);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.clearAllMocks());

  describe('execute', () => {
    const ticketId = 't-1';
    const ownerId = 'owner-1';
    const organizerId = 'org-1';

    const createMockTicket = (status = TicketStatus.VALID) => ({
      id: ticketId,
      status,
      user: { id: ownerId },
      ticketType: {
        id: 'type-1',
        event: { id: 'event-1', organizerId },
      },
    });

    const mockTicketFetch = (ticket: ReturnType<typeof createMockTicket>) => {
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce({ id: ticket.id })
        .mockResolvedValueOnce(ticket);
    };

    it('deve atualizar com sucesso se for o organizador do evento (com pessimistic_write lock)', async () => {
      const ticket = createMockTicket();
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
      mockQueryRunner.manager.save.mockResolvedValue(ticket);

      const result = await useCase.execute(
        ticketId,
        { status: TicketStatus.USED },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockQueryRunner.manager.findOne).toHaveBeenNthCalledWith(
        1,
        Ticket,
        {
          where: { id: ticketId },
          lock: { mode: 'pessimistic_write' },
        },
      );
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockCacheService.del).toHaveBeenCalledWith(
        'ticket-types:id:type-1',
      );
      expect(mockCacheService.del).toHaveBeenCalledWith('events:id:event-1');
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:event-1:*',
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'events:list:*',
      );
      expect(result).toBeDefined();
    });

    it('deve atualizar com sucesso se for ADMIN', async () => {
      const ticket = createMockTicket();
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
      mockQueryRunner.manager.save.mockResolvedValue(ticket);

      const result = await useCase.execute(
        ticketId,
        { status: TicketStatus.USED },
        'admin-1',
        UserRole.ADMIN,
      );

      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('deve lançar ForbiddenException se o próprio comprador (isOwner) tentar alterar status', async () => {
      const ticket = createMockTicket();
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.CANCELLED },
          ownerId,
          UserRole.USER,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar ForbiddenException se o próprio comprador (isOwner) tentar trocar de lote', async () => {
      const ticket = createMockTicket();
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { ticketTypeId: 'type-vip' },
          ownerId,
          UserRole.USER,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
    });

    it('deve lançar ForbiddenException se não for organizador nem ADMIN', async () => {
      const ticket = createMockTicket();
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.USED },
          'outro-user',
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve permitir USED -> USED no mesmo lote sem alterar estoque', async () => {
      const ticket = createMockTicket(TicketStatus.USED);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
      mockQueryRunner.manager.save.mockResolvedValue(ticket);

      const result = await useCase.execute(
        ticketId,
        { status: TicketStatus.USED, ticketTypeId: 'type-1' },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(result).toBeDefined();
    });

    it('deve lançar ConflictException ao tentar reativar ingresso USED para VALID', async () => {
      const ticket = createMockTicket(TicketStatus.USED);
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.VALID },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar ConflictException ao tentar cancelar ingresso USED (sem devolver estoque)', async () => {
      const ticket = createMockTicket(TicketStatus.USED);
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.CANCELLED },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar ConflictException ao tentar alterar o lote de um ingresso USED', async () => {
      const ticket = createMockTicket(TicketStatus.USED);
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { ticketTypeId: 'type-2' },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
    });

    it('deve lançar ConflictException ao tentar marcar ingresso CANCELLED como USED', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockTicketFetch(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.USED },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
    });

    it('deve ajustar estoque apenas uma vez em VALID -> CANCELLED com troca de lote A -> B', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      const newTicketType = {
        id: 'type-2',
        price: 150,
        event: { id: 'event-1' },
      };

      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(newTicketType)
        .mockResolvedValueOnce({
          ...ticket,
          status: TicketStatus.CANCELLED,
          ticketType: newTicketType,
        });

      await useCase.execute(
        ticketId,
        { status: TicketStatus.CANCELLED, ticketTypeId: 'type-2' },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledTimes(1);
      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockTicketTypesRepo.decrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
    });

    it('deve decrementar apenas o novo lote em CANCELLED -> VALID com troca de lote A -> B', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      const newTicketType = {
        id: 'type-2',
        price: 150,
        event: { id: 'event-1' },
      };

      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(newTicketType)
        .mockResolvedValueOnce({
          ...ticket,
          status: TicketStatus.VALID,
          ticketType: newTicketType,
        });

      await useCase.execute(
        ticketId,
        { status: TicketStatus.VALID, ticketTypeId: 'type-2' },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledTimes(1);
      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith(
        'type-2',
        1,
        mockQueryRunner.manager,
      );
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
    });

    it('deve retornar sucesso e não chamar rollbackTransaction se a invalidação de cache falhar após o commit', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...ticket,
        status: TicketStatus.CANCELLED,
      });
      mockCacheService.delByPattern.mockRejectedValueOnce(
        new Error('Redis down'),
      );

      const result = await useCase.execute(
        ticketId,
        { status: TicketStatus.CANCELLED },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(result).toBeDefined();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalled();
    });

    it('deve reativar um ingresso cancelado diminuindo o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      await useCase.execute(
        ticketId,
        { status: TicketStatus.VALID },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
    });

    it('deve lançar BadRequestException ao tentar reativar sem estoque (affected === 0)', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockTicketFetch(ticket);

      mockTicketTypesRepo.decrementStock.mockRejectedValueOnce(
        new BadRequestException('Ingressos insuficientes'),
      );

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.VALID },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se ingresso não existir', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);
      await expect(
        useCase.execute(ticketId, {}, organizerId, UserRole.EVENT_CREATOR),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar InternalServerErrorException em falha no banco', async () => {
      mockQueryRunner.manager.findOne.mockRejectedValueOnce(new Error('Fatal'));
      await expect(
        useCase.execute(ticketId, {}, organizerId, UserRole.EVENT_CREATOR),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('deve cancelar um ingresso VALID e incrementar o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...ticket,
        status: TicketStatus.CANCELLED,
      });

      await useCase.execute(
        ticketId,
        { status: TicketStatus.CANCELLED },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
    });

    it('deve alterar o tipo de ingresso com sucesso', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      const newTicketType = {
        id: 'type-2',
        price: 100,
        event: { id: 'event-1' },
      };

      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(newTicketType)
        .mockResolvedValueOnce({ ...ticket, ticketType: newTicketType });

      await useCase.execute(
        ticketId,
        { ticketTypeId: 'type-2' },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith(
        'type-2',
        1,
        mockQueryRunner.manager,
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:event-1:*',
      );
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
    });

    it('deve usar fallback ticket-types:event:* quando eventId não estiver disponível', async () => {
      const ticketWithoutEvent = {
        id: ticketId,
        status: TicketStatus.VALID,
        user: { id: ownerId },
        ticketType: {
          id: 'type-1',
          event: undefined,
        },
      };
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce({ id: ticketId })
        .mockResolvedValueOnce(ticketWithoutEvent)
        .mockResolvedValueOnce({
          ...ticketWithoutEvent,
          status: TicketStatus.USED,
        });
      mockQueryRunner.manager.save.mockResolvedValue(ticketWithoutEvent);

      await useCase.execute(
        ticketId,
        { status: TicketStatus.USED },
        'admin-1',
        UserRole.ADMIN,
      );

      expect(mockCacheService.del).toHaveBeenCalledWith(
        'ticket-types:id:type-1',
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:*',
      );
    });

    it('deve lançar NotFoundException se o novo tipo de ingresso não existir', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

      await expect(
        useCase.execute(
          ticketId,
          { ticketTypeId: 'type-inválido' },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se tentar transferir para outro evento', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      const newTicketType = { id: 'type-2', event: { id: 'outro-evento' } };
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(newTicketType);

      await expect(
        useCase.execute(
          ticketId,
          { ticketTypeId: 'type-2' },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se ingresso sumir do banco após atualização', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      mockTicketFetch(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.USED },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
