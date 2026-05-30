import { Test, TestingModule } from '@nestjs/testing';
import { ValidateTicketUseCase } from './validate-ticket.usecase';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { TicketStatus } from '@tickets/entities/ticket.entity';
import { BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';

describe('ValidateTicketUseCase', () => {
 let useCase: ValidateTicketUseCase;

 const mockTicketsRepository = {
  findByQrCodeWithRelations: jest.fn(),
  save: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    ValidateTicketUseCase,
    { provide: TicketsRepository, useValue: mockTicketsRepository },
   ],
  }).compile();

  useCase = module.get<ValidateTicketUseCase>(ValidateTicketUseCase);
 });

 afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
 });

 describe('execute', () => {
  const qrCode = 'valid-qr-code-token';
  const pastDate = '2020-01-01T00:00:00Z';
  const futureDate = '2099-01-01T00:00:00Z';
  const userId = 'organizer-123';

  let baseTicket: any;

  beforeEach(() => {
   baseTicket = {
    id: 'ticket-1',
    status: TicketStatus.VALID,
    ticketType: {
     name: 'VIP',
     event: { eventDate: pastDate, organizerId: userId },
    },
   };
  });

  it('deve validar o ingresso com sucesso se for o dono do evento', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(baseTicket);
   mockTicketsRepository.save.mockResolvedValueOnce(baseTicket);

   const result = await useCase.execute(qrCode, userId, UserRole.EVENT_CREATOR);

   expect(result.success).toBe(true);
   expect(mockTicketsRepository.save).toHaveBeenCalledWith(expect.objectContaining({ status: TicketStatus.USED }));
  });

  it('deve validar o ingresso com sucesso se for ADMIN (mesmo não sendo dono do evento)', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(baseTicket);
   mockTicketsRepository.save.mockResolvedValueOnce(baseTicket);

   const result = await useCase.execute(qrCode, 'outro-user', UserRole.ADMIN);

   expect(result.success).toBe(true);
  });

  it('deve lançar ForbiddenException se o usuário não for ADMIN nem organizador do evento', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(baseTicket);

   await expect(useCase.execute(qrCode, 'outro-user', UserRole.EVENT_CREATOR)).rejects.toThrow(ForbiddenException);
  });

  it('deve lançar NotFoundException se o qrCode for inválido', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(null);

   await expect(useCase.execute(qrCode, userId, UserRole.EVENT_CREATOR)).rejects.toThrow(NotFoundException);
  });

  it('deve lançar BadRequestException se a data do evento for futura', async () => {
   const ticketFuturo = {
    ...baseTicket,
    ticketType: { ...baseTicket.ticketType, event: { eventDate: futureDate, organizerId: userId } },
   };

   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(ticketFuturo);

   await expect(useCase.execute(qrCode, userId, UserRole.EVENT_CREATOR)).rejects.toThrow(BadRequestException);
  });

  it('deve barrar ingresso cancelado ou já usado', async () => {
   const ticketCancelado = { ...baseTicket, status: TicketStatus.CANCELLED };
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(ticketCancelado);

   await expect(useCase.execute(qrCode, userId, UserRole.EVENT_CREATOR)).rejects.toThrow(BadRequestException);
  });
 });
});