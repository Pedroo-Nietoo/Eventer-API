import { Test, TestingModule } from '@nestjs/testing';
import { ValidateTicketUseCase } from './validate-ticket.usecase';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { TicketStatus } from '@tickets/entities/ticket.entity';
import {
 BadRequestException,
 ForbiddenException,
 NotFoundException,
} from '@nestjs/common';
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
    {
     provide: TicketsRepository,
     useValue: mockTicketsRepository,
    },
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
  const userId = 'organizer-123';

  let baseTicket: any;

  beforeEach(() => {
   baseTicket = {
    id: 'ticket-1',
    status: TicketStatus.VALID,
    ticketType: {
     name: 'VIP',
     event: {
      organizerId: userId,
      eventStartDate: new Date('2020-01-01T00:00:00Z'),
      eventEndDate: new Date('2099-01-01T00:00:00Z'),
     },
    },
   };
  });

  it('deve validar o ingresso com sucesso se for o dono do evento', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    baseTicket,
   );
   mockTicketsRepository.save.mockResolvedValueOnce(baseTicket);

   const result = await useCase.execute(
    qrCode,
    userId,
    UserRole.EVENT_CREATOR,
   );

   expect(result).toEqual({
    success: true,
    message: 'Ingresso validado com sucesso!',
    ticketData: {
     id: 'ticket-1',
     ticketTypeName: 'VIP',
    },
   });

   expect(mockTicketsRepository.save).toHaveBeenCalledWith(
    expect.objectContaining({
     status: TicketStatus.USED,
    }),
   );
  });

  it('deve validar o ingresso com sucesso se for ADMIN mesmo não sendo dono do evento', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    baseTicket,
   );
   mockTicketsRepository.save.mockResolvedValueOnce(baseTicket);

   const result = await useCase.execute(
    qrCode,
    'outro-user',
    UserRole.ADMIN,
   );

   expect(result.success).toBe(true);
  });

  it('deve lançar ForbiddenException se o usuário não for ADMIN nem organizador do evento', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    baseTicket,
   );

   await expect(
    useCase.execute(
     qrCode,
     'outro-user',
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(ForbiddenException);
  });

  it('deve lançar NotFoundException se o qrCode for inválido', async () => {
   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    null,
   );

   await expect(
    useCase.execute(
     qrCode,
     userId,
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(NotFoundException);
  });

  it('deve lançar BadRequestException se o evento ainda não tiver iniciado', async () => {
   const ticketEventoFuturo = {
    ...baseTicket,
    ticketType: {
     ...baseTicket.ticketType,
     event: {
      organizerId: userId,
      eventStartDate: new Date('2099-01-01T00:00:00Z'),
      eventEndDate: new Date('2100-01-01T00:00:00Z'),
     },
    },
   };

   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    ticketEventoFuturo,
   );

   await expect(
    useCase.execute(
     qrCode,
     userId,
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(BadRequestException);
  });

  it('deve lançar BadRequestException se o evento já tiver terminado', async () => {
   const ticketEventoEncerrado = {
    ...baseTicket,
    ticketType: {
     ...baseTicket.ticketType,
     event: {
      organizerId: userId,
      eventStartDate: new Date('2020-01-01T00:00:00Z'),
      eventEndDate: new Date('2020-01-02T00:00:00Z'),
     },
    },
   };

   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    ticketEventoEncerrado,
   );

   await expect(
    useCase.execute(
     qrCode,
     userId,
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(BadRequestException);
  });

  it('deve lançar BadRequestException para ingresso cancelado', async () => {
   const ticketCancelado = {
    ...baseTicket,
    status: TicketStatus.CANCELLED,
   };

   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    ticketCancelado,
   );

   await expect(
    useCase.execute(
     qrCode,
     userId,
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(BadRequestException);
  });

  it('deve lançar BadRequestException para ingresso já utilizado', async () => {
   const ticketUsado = {
    ...baseTicket,
    status: TicketStatus.USED,
   };

   mockTicketsRepository.findByQrCodeWithRelations.mockResolvedValueOnce(
    ticketUsado,
   );

   await expect(
    useCase.execute(
     qrCode,
     userId,
     UserRole.EVENT_CREATOR,
    ),
   ).rejects.toThrow(BadRequestException);
  });
 });
});