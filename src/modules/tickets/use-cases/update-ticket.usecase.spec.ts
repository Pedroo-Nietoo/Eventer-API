import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketUseCase } from './update-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketStatus } from '@tickets/entities/ticket.entity';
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

    it('deve atualizar com sucesso se for o organizador do evento', async () => {
      const ticket = createMockTicket();
      mockQueryRunner.manager.findOne.mockResolvedValue(ticket);
      mockQueryRunner.manager.save.mockResolvedValue(ticket);

      const result = await useCase.execute(
        ticketId,
        { status: TicketStatus.USED },
        organizerId,
        UserRole.EVENT_CREATOR,
      );

      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockCacheService.delByPattern).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('deve atualizar com sucesso se for ADMIN', async () => {
      const ticket = createMockTicket();
      mockQueryRunner.manager.findOne.mockResolvedValue(ticket);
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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.USED },
          'outro-user',
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve lançar ConflictException ao tentar reativar ingresso USED para VALID', async () => {
      const ticket = createMockTicket(TicketStatus.USED);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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

    it('não deve chamar rollbackTransaction se a invalidação de cache falhar após o commit', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce({ ...ticket, status: TicketStatus.CANCELLED });
      mockCacheService.delByPattern.mockRejectedValueOnce(
        new Error('Redis down'),
      );

      await expect(
        useCase.execute(
          ticketId,
          { status: TicketStatus.CANCELLED },
          organizerId,
          UserRole.EVENT_CREATOR,
        ),
      ).rejects.toThrow('Redis down');

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('deve reativar um ingresso cancelado diminuindo o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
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
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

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

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce({ ...ticket, status: TicketStatus.CANCELLED });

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

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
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
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
    });

    it('deve lançar NotFoundException se o novo tipo de ingresso não existir', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(null);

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

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(newTicketType);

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

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(null);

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
