import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketUseCase } from './update-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketStatus } from '@tickets/entities/ticket.entity';
import { BadRequestException, InternalServerErrorException, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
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
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
  });

  afterEach(() => jest.clearAllMocks());

  describe('execute', () => {
    const ticketId = 't-1';
    const userId = 'user-1';

    const createMockTicket = (status = TicketStatus.VALID) => ({
      id: ticketId,
      status,
      user: { id: userId },
      ticketType: { id: 'type-1', event: { id: 'event-1', organizerId: 'org-1' } },
    });

    it('deve atualizar com sucesso se for o dono', async () => {
      const ticket = createMockTicket();
      mockQueryRunner.manager.findOne.mockResolvedValue(ticket);
      mockQueryRunner.manager.save.mockResolvedValue(ticket);

      const result = await useCase.execute(ticketId, { status: TicketStatus.USED }, userId, UserRole.USER);

      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
      expect(mockCacheService.delByPattern).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('deve lançar ForbiddenException se não for dono, organizador ou ADMIN', async () => {
      const ticket = createMockTicket();
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      await expect(useCase.execute(ticketId, { status: TicketStatus.USED }, 'outro-user', UserRole.USER)).rejects.toThrow(ForbiddenException);
    });

    it('deve reativar um ingresso cancelado diminuindo o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      await useCase.execute(ticketId, { status: TicketStatus.VALID }, userId, UserRole.USER);

      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
    });

    it('deve lançar BadRequestException ao tentar reativar sem estoque (affected === 0)', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      mockTicketTypesRepo.decrementStock.mockRejectedValueOnce(new BadRequestException('Ingressos insuficientes'));

      await expect(useCase.execute(ticketId, { status: TicketStatus.VALID }, userId, UserRole.USER))
        .rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se ingresso não existir', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);
      await expect(useCase.execute(ticketId, {}, userId, UserRole.USER)).rejects.toThrow(NotFoundException);
    });

    it('deve lançar InternalServerErrorException em falha no banco', async () => {
      mockQueryRunner.manager.findOne.mockRejectedValueOnce(new Error('Fatal'));
      await expect(useCase.execute(ticketId, {}, userId, UserRole.USER)).rejects.toThrow(InternalServerErrorException);
    });

    it('deve cancelar um ingresso e incrementar o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce({ ...ticket, status: TicketStatus.CANCELLED });

      await useCase.execute(ticketId, { status: TicketStatus.CANCELLED }, userId, UserRole.USER);

      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
    });

    it('deve alterar o tipo de ingresso com sucesso', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      const newTicketType = { id: 'type-2', price: 100, event: { id: 'event-1' } };

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(newTicketType)
        .mockResolvedValueOnce({ ...ticket, ticketType: newTicketType });

      await useCase.execute(ticketId, { ticketTypeId: 'type-2' }, userId, UserRole.USER);

      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith('type-1', 1, mockQueryRunner.manager);
      expect(mockTicketTypesRepo.decrementStock).toHaveBeenCalledWith('type-2', 1, mockQueryRunner.manager);
      expect(mockQueryRunner.manager.save).toHaveBeenCalled();
    });

    it('deve lançar NotFoundException se o novo tipo de ingresso não existir', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(null);

      await expect(
        useCase.execute(ticketId, { ticketTypeId: 'type-inválido' }, userId, UserRole.USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se tentar transferir para outro evento', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);
      const newTicketType = { id: 'type-2', event: { id: 'outro-evento' } };

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(newTicketType);

      await expect(
        useCase.execute(ticketId, { ticketTypeId: 'type-2' }, userId, UserRole.USER),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se ingresso sumir do banco após atualização', async () => {
      const ticket = createMockTicket(TicketStatus.VALID);

      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(ticket)
        .mockResolvedValueOnce(null);

      await expect(
        useCase.execute(ticketId, { status: TicketStatus.USED }, userId, UserRole.USER),
      ).rejects.toThrow(NotFoundException);
    });
  });
});