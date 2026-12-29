import { Test, TestingModule } from '@nestjs/testing';
import { MailService } from './mail.service';
import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException, Logger } from '@nestjs/common';
import { Resend } from 'resend';
import * as fs from 'node:fs/promises';
import * as handlebars from 'handlebars';
import puppeteer from 'puppeteer';
import { SendTicketsEmailDto } from '@common/dtos/send-tickets-email.dto';

jest.mock('resend');
jest.mock('node:fs/promises');
jest.mock('handlebars');
jest.mock('puppeteer');

describe('MailService', () => {
  let service: MailService;
  let sendMock: jest.Mock;

  const mockConfigService = {
    getOrThrow: jest.fn((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_123456789';
      throw new Error(`Missing env var: ${key}`);
    }),
    get: jest.fn((key: string) => {
      if (key === 'MAIL_FROM') return undefined;
      if (key === 'PUPPETEER_EXECUTABLE_PATH') return undefined;
      return undefined;
    }),
  };

  const mockPdfBuffer = new Uint8Array([1, 2, 3]);

  const mockPage = {
    setContent: jest.fn().mockResolvedValue(undefined),
    pdf: jest.fn().mockResolvedValue(mockPdfBuffer),
    close: jest.fn().mockResolvedValue(undefined),
  };

  const mockBrowser = {
    connected: true,
    newPage: jest.fn().mockResolvedValue(mockPage),
    close: jest.fn().mockResolvedValue(undefined),
  };

  const emailParams: SendTicketsEmailDto = {
    to: 'cliente@test.com',
    userName: 'Pedro Nieto',
    eventName: 'Dev Conference',
    eventDate: '10/10/2026',
    eventTime: '20:00',
    eventLocation: 'Centro de Convenções - Rua Principal, 100',
    totalPrice: 'R$ 150,00',
    tickets: [
      {
        ticketId: 't-1',
        ticketType: 'VIP',
        attendeeName: 'João Silva',
        qrCodeBuffer: Buffer.from('fake-qr-code'),
      },
    ],
  };

  beforeEach(async () => {
    sendMock = jest.fn();
    mockBrowser.connected = true;

    (Resend as jest.Mock).mockImplementation(() => ({
      emails: {
        send: sendMock,
      },
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);

    (fs.readFile as jest.Mock).mockResolvedValue(
      '<html><body>{{userName}}</body></html>',
    );

    (handlebars.compile as jest.Mock).mockReturnValue(() => 'compiled-html');

    (puppeteer.launch as jest.Mock).mockResolvedValue(mockBrowser);

    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('configuração inicial', () => {
    it('deve obter RESEND_API_KEY via getOrThrow e usar remetente padrão quando MAIL_FROM não estiver definido', async () => {
      sendMock.mockResolvedValueOnce({
        data: { id: 'email-id' },
        error: null,
      });

      await service.sendTicketsEmail(emailParams);

      expect(mockConfigService.getOrThrow).toHaveBeenCalledWith(
        'RESEND_API_KEY',
      );
      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'Eventer <onboarding@resend.dev>',
        }),
      );
    });

    it('deve utilizar MAIL_FROM customizado quando configurado', async () => {
      const customConfigService = {
        getOrThrow: jest.fn().mockReturnValue('re_custom'),
        get: jest.fn((key: string) =>
          key === 'MAIL_FROM' ? 'Custom <noreply@eventer.com>' : undefined,
        ),
      };

      const module = await Test.createTestingModule({
        providers: [
          MailService,
          { provide: ConfigService, useValue: customConfigService },
        ],
      }).compile();

      const customService = module.get<MailService>(MailService);
      sendMock.mockResolvedValueOnce({
        data: { id: 'email-custom' },
        error: null,
      });

      await customService.sendDeletionWarningEmail('a@test.com', 'Ana');

      expect(sendMock).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'Custom <noreply@eventer.com>',
        }),
      );
    });
  });

  describe('sendTicketsEmail', () => {
    it('deve processar o PDF em lote e enviar o e-mail com sucesso', async () => {
      sendMock.mockResolvedValue({
        data: { id: 'email-id' },
        error: null,
      });

      const result = await service.sendTicketsEmail(emailParams);

      expect(result).toBe(true);
      expect(fs.readFile).toHaveBeenCalledTimes(2);
      expect(mockPage.close).toHaveBeenCalledTimes(1);
      expect(mockBrowser.close).not.toHaveBeenCalled();
      expect(sendMock).toHaveBeenCalled();
    });

    it('deve cachear templates compilados e reutilizar a instância do browser entre envios', async () => {
      sendMock.mockResolvedValue({
        data: { id: 'email-id' },
        error: null,
      });

      await service.sendTicketsEmail(emailParams);
      await service.sendTicketsEmail(emailParams);

      expect(fs.readFile).toHaveBeenCalledTimes(2);
      expect(handlebars.compile).toHaveBeenCalledTimes(2);
      expect(puppeteer.launch).toHaveBeenCalledTimes(1);
      expect(mockPage.close).toHaveBeenCalledTimes(2);
    });

    it('deve recriar o browser se a instância anterior estiver desconectada', async () => {
      sendMock.mockResolvedValue({
        data: { id: 'email-id' },
        error: null,
      });

      await service.sendTicketsEmail(emailParams);
      mockBrowser.connected = false;
      await service.sendTicketsEmail(emailParams);

      expect(puppeteer.launch).toHaveBeenCalledTimes(2);
    });

    it('deve garantir que a página seja fechada mesmo se a geração do PDF falhar', async () => {
      mockPage.setContent.mockRejectedValueOnce(new Error('Page Error'));

      await expect(service.sendTicketsEmail(emailParams)).rejects.toThrow(
        InternalServerErrorException,
      );

      expect(mockPage.close).toHaveBeenCalledTimes(1);
      expect(sendMock).not.toHaveBeenCalled();
    });

    it('deve fechar o browser compartilhado em onModuleDestroy', async () => {
      sendMock.mockResolvedValue({
        data: { id: 'email-id' },
        error: null,
      });

      await service.sendTicketsEmail(emailParams);
      await service.onModuleDestroy();

      expect(mockBrowser.close).toHaveBeenCalledTimes(1);
    });

    it('deve falhar se o provedor de e-mail retornar erro', async () => {
      sendMock.mockResolvedValue({
        data: null,
        error: {
          message: 'Resend API Error',
        },
      });

      await expect(service.sendTicketsEmail(emailParams)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('deve lançar erro se a leitura de templates falhar', async () => {
      (fs.readFile as jest.Mock).mockRejectedValueOnce(
        new Error('File not found'),
      );

      await expect(service.sendTicketsEmail(emailParams)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('sendDeletionWarningEmail', () => {
    const to = 'usuario@test.com';
    const userName = 'João Teste';

    it('deve enviar e-mail de aviso com sucesso usando o template em arquivo', async () => {
      (fs.readFile as jest.Mock).mockResolvedValueOnce(
        '<html>{{userName}}</html>',
      );
      sendMock.mockResolvedValueOnce({
        data: { id: 'email-123' },
        error: null,
      });

      const result = await service.sendDeletionWarningEmail(to, userName);

      expect(result).toBe(true);
      expect(fs.readFile).toHaveBeenCalled();
      expect(sendMock).toHaveBeenCalled();
    });

    it('deve utilizar o template hardcoded (fallback) se a leitura do arquivo falhar', async () => {
      (fs.readFile as jest.Mock).mockRejectedValueOnce(
        new Error('File not found'),
      );
      sendMock.mockResolvedValueOnce({
        data: { id: 'email-123' },
        error: null,
      });

      const result = await service.sendDeletionWarningEmail(to, userName);

      expect(result).toBe(true);
      expect(sendMock).toHaveBeenCalled();
    });

    it('deve retornar false e logar o erro se a API do Resend retornar um erro', async () => {
      (fs.readFile as jest.Mock).mockResolvedValueOnce(
        '<html>{{userName}}</html>',
      );
      sendMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'Limite excedido na API' },
      });

      const result = await service.sendDeletionWarningEmail(to, userName);

      expect(result).toBe(false);
      expect(sendMock).toHaveBeenCalled();
    });

    it('deve retornar false se ocorrer uma exceção inesperada durante o processo', async () => {
      (fs.readFile as jest.Mock).mockResolvedValueOnce(
        '<html>{{userName}}</html>',
      );
      sendMock.mockRejectedValueOnce(new Error('Erro de conexão grave'));

      const result = await service.sendDeletionWarningEmail(to, userName);

      expect(result).toBe(false);
    });
  });
});
