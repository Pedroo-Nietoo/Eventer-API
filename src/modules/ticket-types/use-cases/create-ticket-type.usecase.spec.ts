import { Test, TestingModule } from '@nestjs/testing';
import { CreateTicketTypeUseCase } from './create-ticket-type.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { TicketTypeMapper } from '@ticket-types/mappers/ticket-type.mapper';
import { CreateTicketTypeDto } from '@ticket-types/dto/create-ticket-type.dto';
import { Logger, NotFoundException, InternalServerErrorException, ForbiddenException } from '@nestjs/common';
import { CacheService } from '@infra/redis/services/cache.service';
import { UserRole } from '@common/enums/role.enum';

describe('CreateTicketTypeUseCase', () => {
 let useCase: CreateTicketTypeUseCase;

 const mockManager = { findOne: jest.fn() };
 const mockTicketTypesRepository = { create: jest.fn(), save: jest.fn(), manager: mockManager };
 const mockCacheService = { del: jest.fn(), delByPattern: jest.fn() };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    CreateTicketTypeUseCase,
    { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
    { provide: CacheService, useValue: mockCacheService },
   ],
  }).compile();

  useCase = module.get<CreateTicketTypeUseCase>(CreateTicketTypeUseCase);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => jest.clearAllMocks());

 const mockDto: CreateTicketTypeDto = { name: 'VIP', price: 250, totalQuantity: 100, eventId: '123' };
 const mockEntity = { ...mockDto, id: 't-1' };
 const mockEvent = { id: '123', slug: 'evento-teste', organizerId: 'user-1' };

 it('deve criar, invalidar cache e retornar a entidade quando o usuário é o dono do evento', async () => {
  mockManager.findOne.mockResolvedValueOnce(mockEvent);
  mockTicketTypesRepository.create.mockReturnValue(mockEntity);
  mockTicketTypesRepository.save.mockResolvedValueOnce(mockEntity);
  jest.spyOn(TicketTypeMapper, 'toResponse').mockReturnValue(mockEntity as any);

  const result = await useCase.execute(mockDto, 'user-1', UserRole.EVENT_CREATOR);

  expect(mockCacheService.delByPattern).toHaveBeenCalledWith('ticket-types:event:123:*');
  expect(mockCacheService.del).toHaveBeenCalledWith('events:id:123');
  expect(mockCacheService.del).toHaveBeenCalledWith('events:slug:evento-teste');
  expect(mockCacheService.delByPattern).toHaveBeenCalledWith('events:list:*');
  expect(result.id).toBe('t-1');
 });

 it('deve criar com sucesso se o usuário não for dono do evento, mas for ADMIN', async () => {
  mockManager.findOne.mockResolvedValueOnce(mockEvent);
  mockTicketTypesRepository.create.mockReturnValue(mockEntity);
  mockTicketTypesRepository.save.mockResolvedValueOnce(mockEntity);
  jest.spyOn(TicketTypeMapper, 'toResponse').mockReturnValue(mockEntity as any);

  const result = await useCase.execute(mockDto, 'outrouser', UserRole.ADMIN);

  expect(result.id).toBe('t-1');
 });

 it('deve lançar ForbiddenException se o usuário não for dono e não for ADMIN', async () => {
  mockManager.findOne.mockResolvedValueOnce(mockEvent);

  await expect(useCase.execute(mockDto, 'outrouser', UserRole.EVENT_CREATOR)).rejects.toThrow(ForbiddenException);
  expect(mockTicketTypesRepository.create).not.toHaveBeenCalled();
 });

 it('deve lançar NotFoundException se o evento não existir', async () => {
  mockManager.findOne.mockResolvedValueOnce(null);

  await expect(useCase.execute(mockDto, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
 });

 it('deve lançar erro genérico ao falhar a persistência no banco', async () => {
  mockManager.findOne.mockResolvedValueOnce(mockEvent);
  mockTicketTypesRepository.create.mockReturnValue(mockEntity);
  mockTicketTypesRepository.save.mockRejectedValueOnce({});

  const loggerSpy = jest.spyOn(Logger.prototype, 'error');

  await expect(useCase.execute(mockDto, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(InternalServerErrorException);

  expect(loggerSpy).toHaveBeenCalledWith('Erro ao criar tipo de ingresso: Erro desconhecido', 'Sem stack trace');
 });
});