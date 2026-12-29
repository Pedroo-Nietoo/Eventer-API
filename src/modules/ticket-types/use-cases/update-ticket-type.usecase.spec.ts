import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketTypeUseCase } from './update-ticket-type.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CacheService } from '@infra/redis/services/cache.service';
import { UserRole } from '@common/enums/role.enum';
import { TicketTypeMapper } from '@ticket-types/mappers/ticket-type.mapper';

describe('UpdateTicketTypeUseCase', () => {
  let useCase: UpdateTicketTypeUseCase;

  const mockQueryBuilder = {
    innerJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };

  const mockManager = {
    createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    save: jest.fn(),
    transaction: jest.fn().mockImplementation(async (cb) => await cb(mockManager)),
  };

  const mockTicketTypesRepository = { get manager() { return mockManager; } };
  const mockCacheService = { del: jest.fn(), delByPattern: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateTicketTypeUseCase,
        { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();
    useCase = module.get<UpdateTicketTypeUseCase>(UpdateTicketTypeUseCase);

    jest.spyOn(TicketTypeMapper, 'toResponse').mockImplementation((val: any) => val);
  });

  afterEach(() => jest.clearAllMocks());

  const mockTicketType = {
    id: '1', name: 'Lote', totalQuantity: 100, availableQuantity: 80,
    event: { id: 'event-1', organizerId: 'user-1' }
  };

  it('deve atualizar o estoque com sucesso se o usuário for o dono', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 150 }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalled();
    expect(mockCacheService.del).toHaveBeenCalledWith('ticket-types:id:1');
    expect(mockCacheService.delByPattern).toHaveBeenCalledWith('ticket-types:event:event-1:*');
    expect(mockCacheService.del).toHaveBeenCalledWith('events:id:event-1');
    expect(mockCacheService.delByPattern).toHaveBeenCalledWith('events:list:*');
  });

  it('deve usar fallback ticket-types:event:* quando eventId não estiver presente na resposta', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));
    jest.spyOn(TicketTypeMapper, 'toResponse').mockReturnValueOnce({ id: '1' } as any);

    await useCase.execute('1', { name: 'Sem Evento' }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockCacheService.delByPattern).toHaveBeenCalledWith('ticket-types:event:*');
  });

  it('deve atualizar o estoque com sucesso se o usuário não for dono, mas for ADMIN', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 150 }, 'other', UserRole.ADMIN);

    expect(mockManager.save).toHaveBeenCalled();
  });

  it('deve lançar ForbiddenException se não for dono e nem ADMIN', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });

    await expect(useCase.execute('1', { name: 'Novo' }, 'other', UserRole.EVENT_CREATOR)).rejects.toThrow(ForbiddenException);
    expect(mockManager.save).not.toHaveBeenCalled();
  });

  it('deve atualizar apenas nome e não checar o if de estoque', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { name: 'Novo Nome' }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Novo Nome', availableQuantity: 80 }));
  });

  it('deve passar direto se totalQuantity enviada for exata e igual a do banco', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 100, name: 'Editado' }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalledWith(expect.objectContaining({ totalQuantity: 100, name: 'Editado' }));
  });

  it('deve lançar BadRequestException se quantidade for menor que ingressos já vendidos', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce({ ...mockTicketType });

    await expect(useCase.execute('1', { totalQuantity: 15 }, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(BadRequestException);
    expect(mockCacheService.del).not.toHaveBeenCalled();
  });

  it('deve lançar NotFoundException se o lote não existir', async () => {
    mockQueryBuilder.getOne.mockResolvedValueOnce(null);

    await expect(useCase.execute('1', { name: 'Teste' }, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
  });
});