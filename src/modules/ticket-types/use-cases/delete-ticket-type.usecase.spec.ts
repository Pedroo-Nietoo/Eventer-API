import { Test, TestingModule } from '@nestjs/testing';
import { DeleteTicketTypeUseCase } from './delete-ticket-type.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CacheService } from '@infra/redis/services/cache.service';
import { UserRole } from '@common/enums/role.enum';

describe('DeleteTicketTypeUseCase', () => {
 let useCase: DeleteTicketTypeUseCase;

 const mockManager = { findOne: jest.fn() };
 const mockTicketTypesRepository = { softDelete: jest.fn(), manager: mockManager };
 const mockCacheService = { del: jest.fn(), delByPattern: jest.fn() };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    DeleteTicketTypeUseCase,
    { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
    { provide: CacheService, useValue: mockCacheService },
   ],
  }).compile();
  useCase = module.get<DeleteTicketTypeUseCase>(DeleteTicketTypeUseCase);
 });

 afterEach(() => jest.clearAllMocks());

 const mockTicketType = {
  id: '1', totalQuantity: 100, availableQuantity: 100,
  event: { id: 'event-1', slug: 'evento-1', organizerId: 'user-1' }
 };

 it('deve excluir o lote e invalidar o cache se for o dono', async () => {
  mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
  mockTicketTypesRepository.softDelete.mockResolvedValueOnce({ affected: 1 });

  await useCase.execute('1', 'user-1', UserRole.EVENT_CREATOR);

  expect(mockTicketTypesRepository.softDelete).toHaveBeenCalledWith('1');
  expect(mockCacheService.del).toHaveBeenCalledWith('ticket-types:id:1');
  expect(mockCacheService.delByPattern).toHaveBeenCalledWith('ticket-types:event:event-1:*');
  expect(mockCacheService.del).toHaveBeenCalledWith('events:id:event-1');
  expect(mockCacheService.del).toHaveBeenCalledWith('events:slug:evento-1');
  expect(mockCacheService.delByPattern).toHaveBeenCalledWith('events:list:*');
 });

 it('deve excluir o lote se não for o dono, mas for ADMIN', async () => {
  mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
  mockTicketTypesRepository.softDelete.mockResolvedValueOnce({ affected: 1 });

  await useCase.execute('1', 'other', UserRole.ADMIN);

  expect(mockTicketTypesRepository.softDelete).toHaveBeenCalledWith('1');
 });

 it('deve lançar ForbiddenException se não for o dono nem ADMIN', async () => {
  mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });

  await expect(useCase.execute('1', 'other', UserRole.EVENT_CREATOR)).rejects.toThrow(ForbiddenException);
  expect(mockTicketTypesRepository.softDelete).not.toHaveBeenCalled();
 });

 it('deve lançar NotFoundException se o lote não for achado no banco', async () => {
  mockManager.findOne.mockResolvedValueOnce(null);
  await expect(useCase.execute('1', 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
 });

 it('deve lançar BadRequestException se houver ingressos vendidos', async () => {
  mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType, availableQuantity: 95 });
  await expect(useCase.execute('1', 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(BadRequestException);
 });

 it('deve lançar NotFoundException se o softDelete falhar (affected === 0)', async () => {
  mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType, totalQuantity: 10, availableQuantity: 10 });
  mockTicketTypesRepository.softDelete.mockResolvedValueOnce({ affected: 0 });

  await expect(useCase.execute('1', 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
  expect(mockCacheService.del).not.toHaveBeenCalled();
 });
});