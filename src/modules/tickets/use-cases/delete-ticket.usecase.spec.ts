import { Test, TestingModule } from '@nestjs/testing';
import { DeleteTicketUseCase } from './delete-ticket.usecase';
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

describe('DeleteTicketUseCase', () => {
  let useCase: DeleteTicketUseCase;
  let warnSpy: jest.SpyInstance;

  const mockQueryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: {
      findOne: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  const mockTicketTypesRepo = {
    incrementStock: jest.fn(),
  };

  const mockCacheService = {
    del: jest.fn(),
    delByPattern: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeleteTicketUseCase,
        { provide: DataSource, useValue: mockDataSource },
        { provide: TicketTypesRepository, useValue: mockTicketTypesRepo },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();

    useCase = module.get<DeleteTicketUseCase>(DeleteTicketUseCase);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.clearAllMocks());

  describe('execute', () => {
    const ticketId = 't-1';
    const userId = 'user-1';

    const mockTicket = {
      id: ticketId,
      status: TicketStatus.VALID,
      user: { id: userId },
      ticketType: { id: 'type-1', event: { id: 'e1', organizerId: 'org-1' } },
    };

    it('deve realizar cancelamento atômico com sucesso e devolver estoque se for o dono', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicket);
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });

      await useCase.execute(ticketId, userId, UserRole.USER);

      expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
        Ticket,
        { id: ticketId, status: TicketStatus.VALID },
        { status: TicketStatus.CANCELLED },
      );
      expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
        'type-1',
        1,
        mockQueryRunner.manager,
      );
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockCacheService.del).toHaveBeenCalledWith(
        'ticket-types:id:type-1',
      );
      expect(mockCacheService.del).toHaveBeenCalledWith('events:id:e1');
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:e1:*',
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'events:list:*',
      );
    });

    it('deve usar fallback ticket-types:event:* quando eventId não estiver disponível', async () => {
      const ticketWithoutEvent = {
        ...mockTicket,
        ticketType: { id: 'type-1', event: undefined },
      };
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(ticketWithoutEvent);
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });

      await useCase.execute(ticketId, userId, UserRole.USER);

      expect(mockCacheService.del).toHaveBeenCalledWith(
        'ticket-types:id:type-1',
      );
      expect(mockCacheService.del).not.toHaveBeenCalledWith(
        'events:id:undefined',
      );
      expect(mockCacheService.delByPattern).toHaveBeenCalledWith(
        'ticket-types:event:*',
      );
    });

    it('deve lançar ConflictException e NÃO devolver estoque em cancelamento concorrente (affected === 0)', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicket);
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 0 });

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).rejects.toThrow(ConflictException);

      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
    });

    it('deve concluir com sucesso e não chamar rollbackTransaction se a invalidação de cache falhar após o commit', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicket);
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
      mockCacheService.delByPattern.mockRejectedValueOnce(
        new Error('Redis down'),
      );

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).resolves.toBeUndefined();

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalled();
    });

    it('deve lançar ForbiddenException se não for dono, organizador ou ADMIN', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicket);

      await expect(
        useCase.execute(ticketId, 'outro-user', UserRole.USER),
      ).rejects.toThrow(ForbiddenException);
      expect(mockQueryRunner.manager.update).not.toHaveBeenCalled();
      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se já estiver cancelado', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...mockTicket,
        status: TicketStatus.CANCELLED,
      });

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).rejects.toThrow(BadRequestException);
      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se já estiver usado', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce({
        ...mockTicket,
        status: TicketStatus.USED,
      });

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).rejects.toThrow(BadRequestException);
      expect(mockTicketTypesRepo.incrementStock).not.toHaveBeenCalled();
    });

    it('deve lançar NotFoundException se não existir', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar InternalServerErrorException em falha do banco', async () => {
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(mockTicket);
      mockQueryRunner.manager.update.mockRejectedValueOnce(new Error('Fatal'));

      await expect(
        useCase.execute(ticketId, userId, UserRole.USER),
      ).rejects.toThrow(InternalServerErrorException);
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
    });
  });
});
