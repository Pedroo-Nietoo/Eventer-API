import { Test, TestingModule } from '@nestjs/testing';
import { UpdateTicketTypeUseCase } from './update-ticket-type.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CacheService } from '@infra/redis/services/cache.service';
import { UserRole } from '@common/enums/role.enum';

describe('UpdateTicketTypeUseCase', () => {
  let useCase: UpdateTicketTypeUseCase;

  const mockManager = {
    findOne: jest.fn(),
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
  });

  afterEach(() => jest.clearAllMocks());

  const mockTicketType = {
    id: '1', name: 'Lote', totalQuantity: 100, availableQuantity: 80,
    event: { organizerId: 'user-1' }
  };

  it('deve atualizar o estoque com sucesso se o usuário for o dono', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 150 }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalled();
    expect(mockCacheService.del).toHaveBeenCalledWith('ticket-types:id:1');
    expect(mockCacheService.delByPattern).toHaveBeenCalledWith('ticket-types:list:*');
  });

  it('deve atualizar o estoque com sucesso se o usuário não for dono, mas for ADMIN', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 150 }, 'other', UserRole.ADMIN);

    expect(mockManager.save).toHaveBeenCalled();
  });

  it('deve lançar ForbiddenException se não for dono e nem ADMIN', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });

    await expect(useCase.execute('1', { name: 'Novo' }, 'other', UserRole.EVENT_CREATOR)).rejects.toThrow(ForbiddenException);
    expect(mockManager.save).not.toHaveBeenCalled();
  });

  it('deve atualizar apenas nome e não checar o if de estoque', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { name: 'Novo Nome' }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Novo Nome', availableQuantity: 80 }));
  });

  it('deve passar direto se totalQuantity enviada for exata e igual a do banco', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });
    mockManager.save.mockImplementationOnce((val) => Promise.resolve(val));

    await useCase.execute('1', { totalQuantity: 100, name: 'Editado' }, 'user-1', UserRole.EVENT_CREATOR);

    expect(mockManager.save).toHaveBeenCalledWith(expect.objectContaining({ totalQuantity: 100, name: 'Editado' }));
  });

  it('deve lançar BadRequestException se quantidade for menor que ingressos já vendidos', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...mockTicketType });

    await expect(useCase.execute('1', { totalQuantity: 15 }, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(BadRequestException);
    expect(mockCacheService.del).not.toHaveBeenCalled();
  });

  it('deve lançar NotFoundException se o lote não existir', async () => {
    mockManager.findOne.mockResolvedValueOnce(null);

    await expect(useCase.execute('1', { name: 'Teste' }, 'user-1', UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
  });
});