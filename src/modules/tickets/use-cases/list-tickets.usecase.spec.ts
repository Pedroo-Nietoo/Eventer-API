import { Test, TestingModule } from '@nestjs/testing';
import { ListTicketsUseCase } from './list-tickets.usecase';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import { UserRole } from '@common/enums/role.enum';

describe('ListTicketsUseCase', () => {
 let useCase: ListTicketsUseCase;

 const mockTicketsRepository = {
  findAllWithRelations: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    ListTicketsUseCase,
    { provide: TicketsRepository, useValue: mockTicketsRepository },
   ],
  }).compile();

  useCase = module.get<ListTicketsUseCase>(ListTicketsUseCase);
 });

 afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
 });

 describe('execute', () => {
  const mockEntities = [{ id: 't-1', status: 'VALID' }];
  const userId = 'user-123';

  it('deve passar um objeto vazio no whereOptions se for ADMIN', async () => {
   mockTicketsRepository.findAllWithRelations.mockResolvedValueOnce([mockEntities, 1]);
   jest.spyOn(TicketMapper, 'toResponseList').mockReturnValueOnce(mockEntities as any);

   await useCase.execute({ page: 1, limit: 10 }, userId, UserRole.ADMIN);

   expect(mockTicketsRepository.findAllWithRelations).toHaveBeenCalledWith(0, 10, {});
  });

  it('deve passar o filtro de user no whereOptions se for USER comum', async () => {
   mockTicketsRepository.findAllWithRelations.mockResolvedValueOnce([mockEntities, 1]);
   jest.spyOn(TicketMapper, 'toResponseList').mockReturnValueOnce(mockEntities as any);

   await useCase.execute({ page: 1, limit: 10 }, userId, UserRole.USER);

   expect(mockTicketsRepository.findAllWithRelations).toHaveBeenCalledWith(0, 10, { user: { id: userId } });
  });
 });
});