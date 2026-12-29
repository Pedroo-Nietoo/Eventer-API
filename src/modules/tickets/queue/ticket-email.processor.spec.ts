import { Test, TestingModule } from '@nestjs/testing';
import { TicketEmailProcessor } from './ticket-email.processor';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import {
  MAIL_PROVIDER,
  type MailProvider,
} from '@services/mail/ports/mail-provider.port';
import { GenerateQrCodeImageService } from '@services/generate-qrcode-image.service';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

describe('TicketEmailProcessor', () => {
 let processor: TicketEmailProcessor;
 let ticketsRepository: TicketsRepository;
 let generateQrCodeImageService: GenerateQrCodeImageService;
 let mailService: MailProvider;

 const mockTicketsRepository = {
  findByIdWithRelations: jest.fn(),
 };

 const mockGenerateQrCodeImageService = {
  execute: jest.fn(),
 };

 const mockMailService = {
  sendTicketsEmail: jest.fn(),
 };

 const mockJob = {
  data: {
   tickets: [
    {
     ticketId: 'ticket-123',
     token: 'token-abc',
     attendeeName: 'João Silva',
    },
   ],
  },
 } as Job;

 const mockTicket = {
  id: 'ticket-123',
  purchasePrice: 150.0,
  user: {
   email: 'usuario@teste.com',
   username: 'João Silva',
  },
  ticketType: {
   name: 'VIP',
   event: {
    title: 'Festival de Música',
    eventStartDate: new Date('2026-10-10T20:00:00.000Z'),
    locationName: 'Arena Principal',
    address: 'Rua das Flores, 123',
   },
  },
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    TicketEmailProcessor,
    {
     provide: TicketsRepository,
     useValue: mockTicketsRepository,
    },
    {
     provide: GenerateQrCodeImageService,
     useValue: mockGenerateQrCodeImageService,
    },
    {
     provide: MAIL_PROVIDER,
     useValue: mockMailService,
    },
   ],
  }).compile();

  processor = module.get<TicketEmailProcessor>(TicketEmailProcessor);
  ticketsRepository = module.get<TicketsRepository>(TicketsRepository);
  generateQrCodeImageService = module.get<GenerateQrCodeImageService>(
   GenerateQrCodeImageService,
  );
  mailService = module.get<MailProvider>(MAIL_PROVIDER);

  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => { });
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => { });
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 it('deve processar o job de lote e enviar o e-mail com sucesso', async () => {
  const mockBuffer = Buffer.from('mock-qr-code');

  mockTicketsRepository.findByIdWithRelations.mockResolvedValue(
   mockTicket,
  );

  mockGenerateQrCodeImageService.execute.mockResolvedValue(
   mockBuffer,
  );

  mockMailService.sendTicketsEmail.mockResolvedValue(true);

  await processor.process(mockJob);

  const expectedEventDate = new Intl.DateTimeFormat('pt-BR', {
   dateStyle: 'short',
   timeZone: 'America/Sao_Paulo',
  }).format(mockTicket.ticketType.event.eventStartDate);

  const expectedEventTime = new Intl.DateTimeFormat('pt-BR', {
   timeStyle: 'short',
   timeZone: 'America/Sao_Paulo',
  }).format(mockTicket.ticketType.event.eventStartDate);

  const expectedEventLocation =
   `${mockTicket.ticketType.event.locationName} - ${mockTicket.ticketType.event.address}`;

  const expectedTotalPrice = new Intl.NumberFormat('pt-BR', {
   style: 'currency',
   currency: 'BRL',
  }).format(mockTicket.purchasePrice);

  expect(
   ticketsRepository.findByIdWithRelations,
  ).toHaveBeenCalledWith('ticket-123');

  expect(
   generateQrCodeImageService.execute,
  ).toHaveBeenCalledWith('token-abc');

  expect(mailService.sendTicketsEmail).toHaveBeenCalledWith({
   to: 'usuario@teste.com',
   userName: 'João Silva',
   eventName: 'Festival de Música',
   eventDate: expectedEventDate,
   eventTime: expectedEventTime,
   eventLocation: expectedEventLocation,
   totalPrice: expectedTotalPrice,
   tickets: [
    {
     ticketId: 'ticket-123',
     ticketType: 'VIP',
     attendeeName: 'João Silva',
     qrCodeBuffer: mockBuffer,
    },
   ],
  });

  expect(Logger.prototype.log).toHaveBeenCalledWith(
   'Iniciando processamento de e-mail para lote de 1 ingressos...',
  );
 });

 it('deve abortar o processamento e logar aviso se o ticket base não for encontrado', async () => {
  mockTicketsRepository.findByIdWithRelations.mockResolvedValue(
   null,
  );

  await processor.process(mockJob);

  expect(Logger.prototype.warn).toHaveBeenCalledWith(
   'Tentativa de enviar e-mail para lote inválido ou sem e-mail atrelado.',
  );

  expect(
   generateQrCodeImageService.execute,
  ).not.toHaveBeenCalled();

  expect(
   mailService.sendTicketsEmail,
  ).not.toHaveBeenCalled();
 });

 it('deve abortar o processamento e logar aviso se o usuário não tiver e-mail', async () => {
  const ticketWithoutEmail = {
   ...mockTicket,
   user: {
    ...mockTicket.user,
    email: null,
   },
  };

  mockTicketsRepository.findByIdWithRelations.mockResolvedValue(
   ticketWithoutEmail,
  );

  await processor.process(mockJob);

  expect(Logger.prototype.warn).toHaveBeenCalledWith(
   'Tentativa de enviar e-mail para lote inválido ou sem e-mail atrelado.',
  );

  expect(
   generateQrCodeImageService.execute,
  ).not.toHaveBeenCalled();

  expect(
   mailService.sendTicketsEmail,
  ).not.toHaveBeenCalled();
 });

 it('deve logar erro e relançar exceção caso a geração do QR Code falhe', async () => {
  const error = new Error('Falha no QR Code');

  mockTicketsRepository.findByIdWithRelations.mockResolvedValue(
   mockTicket,
  );

  mockGenerateQrCodeImageService.execute.mockRejectedValue(
   error,
  );

  await expect(processor.process(mockJob)).rejects.toThrow(error);

  expect(Logger.prototype.error).toHaveBeenCalledWith(
   'Falha ao enviar e-mail com PDF para usuario@teste.com: Falha no QR Code',
  );

  expect(
   mailService.sendTicketsEmail,
  ).not.toHaveBeenCalled();
 });

 it('deve logar erro e relançar exceção caso o envio de e-mail falhe', async () => {
  const mockBuffer = Buffer.from('mock-qr-code');

  mockTicketsRepository.findByIdWithRelations.mockResolvedValue(
   mockTicket,
  );

  mockGenerateQrCodeImageService.execute.mockResolvedValue(
   mockBuffer,
  );

  mockMailService.sendTicketsEmail.mockRejectedValue(
   'String Error',
  );

  await expect(processor.process(mockJob)).rejects.toBe('String Error');

  expect(Logger.prototype.error).toHaveBeenCalledWith(
   'Falha ao enviar e-mail com PDF para usuario@teste.com: Erro desconhecido ao processar e-mail',
  );
 });
});