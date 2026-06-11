import { Test, TestingModule } from '@nestjs/testing';
import { ListTicketTypesUseCase } from './list-ticket-types.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '@infra/redis/services/cache.service';

describe('ListTicketTypesUseCase', () => {
 let useCase: ListTicketTypesUseCase;

 const mockTicketTypesRepository = { findByEvent: jest.fn() };
 const mockCacheService = { get: jest.fn(), set: jest.fn() };
 const mockConfigService = { get: jest.fn().mockReturnValue(300) };
 const mockEventId = 'event-uuid-123';

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    ListTicketTypesUseCase,
    { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
    { provide: CacheService, useValue: mockCacheService },
    { provide: ConfigService, useValue: mockConfigService },
   ],
  }).compile();
  useCase = module.get<ListTicketTypesUseCase>(ListTicketTypesUseCase);
 });

 afterEach(() => jest.clearAllMocks());

 it('deve retornar do cache', async () => {
  const mockCached = { data: [], meta: { totalItems: 0 } };
  mockCacheService.get.mockResolvedValueOnce(mockCached);
  const result = await useCase.execute(mockEventId, { page: 1, limit: 10 });
  expect(result).toEqual(mockCached);
 });

 it('deve usar o fallback de page se apenas limit for fornecido (cobre ramificação)', async () => {
  mockCacheService.get.mockResolvedValueOnce(null);
  mockTicketTypesRepository.findByEvent.mockResolvedValueOnce([[], 0]);

  await useCase.execute(mockEventId, { limit: 15 });

  expect(mockTicketTypesRepository.findByEvent).toHaveBeenCalledWith(mockEventId, 0, 15);
 });

 it('deve usar o fallback de limit se apenas page for fornecido (cobre ramificação)', async () => {
  mockCacheService.get.mockResolvedValueOnce(null);
  mockTicketTypesRepository.findByEvent.mockResolvedValueOnce([[], 0]);

  await useCase.execute(mockEventId, { page: 2 });

  expect(mockTicketTypesRepository.findByEvent).toHaveBeenCalledWith(mockEventId, 20, 20);
 });

 it('deve buscar no DB e salvar no cache', async () => {
  mockCacheService.get.mockResolvedValueOnce(null);
  mockTicketTypesRepository.findByEvent.mockResolvedValueOnce([[{ id: '1' }], 1]);

  const result = await useCase.execute(mockEventId, { page: 1, limit: 10 });
  expect(mockCacheService.set).toHaveBeenCalledWith(`ticket-types:event:${mockEventId}:1:10`, result, 300);
 });
});