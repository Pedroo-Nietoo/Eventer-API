import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketUseCase } from './update-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketStatus } from '@tickets/entities/ticket.entity';
import { BadRequestException, InternalServerErrorException, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';

describe('UpdateTicketUseCase', () => {
  let useCase: UpdateTicketUseCase;

  const mockQueryBuilder = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateTicketUseCase,
        { provide: DataSource, useValue: mockDataSource },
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
      expect(result).toBeDefined();
    });

    it('deve lançar ForbiddenException se não for dono, organizador ou ADMIN', async () => {
      const ticket = createMockTicket();
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);

      await expect(useCase.execute(ticketId, { status: TicketStatus.USED }, 'outro-user', UserRole.USER)).rejects.toThrow(ForbiddenException);
    });

    it('deve reativar um ingresso cancelado diminuindo o estoque', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockQueryRunner.manager.findOne.mockResolvedValue(ticket);

      await useCase.execute(ticketId, { status: TicketStatus.VALID }, userId, UserRole.USER);

      expect(mockQueryBuilder.execute).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException ao tentar reativar sem estoque (affected === 0)', async () => {
      const ticket = createMockTicket(TicketStatus.CANCELLED);
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticket);
      mockQueryBuilder.execute.mockResolvedValueOnce({ affected: 0 });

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
  });
});