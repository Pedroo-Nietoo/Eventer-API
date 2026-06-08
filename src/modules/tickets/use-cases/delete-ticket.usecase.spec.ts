import { Test, TestingModule } from '@nestjs/testing';
import { DeleteTicketUseCase } from './delete-ticket.usecase';
import { DataSource } from 'typeorm';
import { TicketStatus } from '@tickets/entities/ticket.entity';
import { BadRequestException, InternalServerErrorException, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { CacheService } from '@infra/redis/services/cache.service';

describe('DeleteTicketUseCase', () => {
 let useCase: DeleteTicketUseCase;

 const mockQueryRunner = {
  connect: jest.fn(),
  startTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  release: jest.fn(),
  manager: {
   update: jest.fn(),
  },
 };

 const mockTicketRepo = {
  findOne: jest.fn(),
 };

 const mockDataSource = {
  getRepository: jest.fn().mockReturnValue(mockTicketRepo),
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
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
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

  it('deve realizar exclusão (cancelamento) com sucesso se for o dono', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce(mockTicket);
   await useCase.execute(ticketId, userId, UserRole.USER);

   expect(mockTicketTypesRepo.incrementStock).toHaveBeenCalledWith(
    'type-1',
    1,
    mockQueryRunner.manager,
   );
   expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
    expect.anything(),
    { id: ticketId },
    { status: TicketStatus.CANCELLED }
   );
   expect(mockCacheService.del).toHaveBeenCalled();
   expect(mockCacheService.delByPattern).toHaveBeenCalled();
  });

  it('deve lançar ForbiddenException se não for dono, organizador ou ADMIN', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce(mockTicket);

   await expect(useCase.execute(ticketId, 'outro-user', UserRole.USER)).rejects.toThrow(ForbiddenException);
  });

  it('deve lançar BadRequestException se já estiver cancelado', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce({ ...mockTicket, status: TicketStatus.CANCELLED });
   await expect(useCase.execute(ticketId, userId, UserRole.USER)).rejects.toThrow(BadRequestException);
  });

  it('deve lançar BadRequestException se já estiver usado', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce({ ...mockTicket, status: TicketStatus.USED });
   await expect(useCase.execute(ticketId, userId, UserRole.USER)).rejects.toThrow(BadRequestException);
  });

  it('deve lançar NotFoundException se não existir', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce(null);
   await expect(useCase.execute(ticketId, userId, UserRole.USER)).rejects.toThrow(NotFoundException);
  });

  it('deve lançar InternalServerErrorException em falha do banco', async () => {
   mockTicketRepo.findOne.mockResolvedValueOnce(mockTicket);
   mockQueryRunner.manager.update.mockRejectedValueOnce(new Error('Fatal'));

   await expect(useCase.execute(ticketId, userId, UserRole.USER)).rejects.toThrow(InternalServerErrorException);
  });
 });
});