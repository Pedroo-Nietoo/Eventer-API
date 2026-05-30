import { Test, TestingModule } from '@nestjs/testing';
import { FindTicketUseCase } from './find-ticket.usecase';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';

describe('FindTicketUseCase', () => {
 let useCase: FindTicketUseCase;

 const mockTicketsRepository = {
  findByIdWithRelations: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    FindTicketUseCase,
    { provide: TicketsRepository, useValue: mockTicketsRepository },
   ],
  }).compile();

  useCase = module.get<FindTicketUseCase>(FindTicketUseCase);
 });

 afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
 });

 describe('execute', () => {
  const ticketId = 'ticket-1';
  const userId = 'user-1';

  const mockTicketEntity = {
   id: ticketId,
   user: { id: userId },
   ticketType: { event: { organizerId: 'organizer-1' } },
  };

  it('deve retornar o ticket se o usuário for o dono do ingresso', async () => {
   mockTicketsRepository.findByIdWithRelations.mockResolvedValueOnce(mockTicketEntity);
   jest.spyOn(TicketMapper, 'toResponse').mockReturnValueOnce({ id: ticketId } as any);

   const result = await useCase.execute(ticketId, userId, UserRole.USER);
   expect(result.id).toEqual(ticketId);
  });

  it('deve retornar o ticket se o usuário for o organizador do evento', async () => {
   mockTicketsRepository.findByIdWithRelations.mockResolvedValueOnce(mockTicketEntity);
   jest.spyOn(TicketMapper, 'toResponse').mockReturnValueOnce({ id: ticketId } as any);

   const result = await useCase.execute(ticketId, 'organizer-1', UserRole.EVENT_CREATOR);
   expect(result.id).toEqual(ticketId);
  });

  it('deve retornar o ticket se o usuário for ADMIN', async () => {
   mockTicketsRepository.findByIdWithRelations.mockResolvedValueOnce(mockTicketEntity);
   jest.spyOn(TicketMapper, 'toResponse').mockReturnValueOnce({ id: ticketId } as any);

   const result = await useCase.execute(ticketId, 'outro-user', UserRole.ADMIN);
   expect(result.id).toEqual(ticketId);
  });

  it('deve lançar ForbiddenException se não for dono, nem organizador, nem ADMIN', async () => {
   mockTicketsRepository.findByIdWithRelations.mockResolvedValueOnce(mockTicketEntity);

   await expect(useCase.execute(ticketId, 'outro-user', UserRole.USER)).rejects.toThrow(ForbiddenException);
  });

  it('deve lançar NotFoundException quando o ingresso não for encontrado', async () => {
   mockTicketsRepository.findByIdWithRelations.mockResolvedValueOnce(null);

   await expect(useCase.execute(ticketId, userId, UserRole.USER)).rejects.toThrow(NotFoundException);
  });
 });
});