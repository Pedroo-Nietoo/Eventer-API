import {
  Injectable,
  Logger,
  InternalServerErrorException,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as handlebars from 'handlebars';
import puppeteer, { Browser } from 'puppeteer';
import { SendTicketsEmailDto } from '@common/dtos/send-tickets-email.dto';
import { MailProvider } from './ports/mail-provider.port';

const DEFAULT_MAIL_FROM = 'Eventer <onboarding@resend.dev>';

const DELETION_WARNING_FALLBACK_TEMPLATE = `
  <h2>Aviso de Exclusão de Conta</h2>
  <p>Olá, {{userName}},</p>
  <p>Gostaríamos de lembrar que a exclusão permanente da sua conta ocorrerá em 7 dias, conforme a sua solicitação.</p>
  <p>Caso tenha mudado de ideia e deseje cancelar este processo, você pode reativar o seu acesso a qualquer momento. Para isso, basta realizar o login normalmente em nosso sistema antes do término deste prazo.</p>
  <br>
  <p>Atenciosamente,<br>Equipe Eventer</p>
`;

@Injectable()
export class MailService implements MailProvider, OnModuleDestroy {
  private readonly resend: Resend;
  private readonly mailFrom: string;
  private readonly logger = new Logger(MailService.name);
  private readonly templateCache = new Map<
    string,
    handlebars.TemplateDelegate
  >();
  private browser: Browser | null = null;
  private browserLaunchPromise: Promise<Browser> | null = null;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.getOrThrow<string>('RESEND_API_KEY');
    this.mailFrom =
      this.configService.get<string>('MAIL_FROM') || DEFAULT_MAIL_FROM;
    this.resend = new Resend(apiKey);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browser) {
      const browserToClose = this.browser;
      this.browser = null;
      await browserToClose.close();
    }
  }

  private async getCompiledTemplate(
    templateName: string,
  ): Promise<handlebars.TemplateDelegate> {
    const cached = this.templateCache.get(templateName);
    if (cached) {
      return cached;
    }

    const templatePath = path.join(__dirname, 'templates', templateName);
    const templateFile = await fs.readFile(templatePath, 'utf8');
    const compiled = handlebars.compile(templateFile);
    this.templateCache.set(templateName, compiled);
    return compiled;
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.connected !== false) {
      return this.browser;
    }

    this.browser = null;

    if (!this.browserLaunchPromise) {
      this.browserLaunchPromise = puppeteer
        .launch({
          headless: true,
          executablePath:
            this.configService.get<string>('PUPPETEER_EXECUTABLE_PATH') ||
            undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--single-process',
          ],
        })
        .then((launchedBrowser) => {
          this.browser = launchedBrowser;
          return launchedBrowser;
        })
        .finally(() => {
          this.browserLaunchPromise = null;
        });
    }

    return this.browserLaunchPromise;
  }

  async sendTicketsEmail(dto: SendTicketsEmailDto): Promise<boolean> {
    const {
      to,
      userName,
      eventName,
      eventDate,
      eventTime,
      eventLocation,
      totalPrice,
      tickets,
    } = dto;

    try {
      const [compiledTicket, compiledPdf] = await Promise.all([
        this.getCompiledTemplate('ticket.hbs'),
        this.getCompiledTemplate('pdf.hbs'),
      ]);

      const orderDate = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date());

      const templateData = {
        userName,
        eventName,
        eventDate,
        eventTime,
        eventLocation,
        orderDate,
        totalPrice,
        ticketType: tickets[0]?.ticketType,
        quantity: tickets.length,
        tickets: tickets.map((t) => ({
          ticketId: t.ticketId,
          ticketType: t.ticketType,
          attendeeName: t.attendeeName,
          qrCodeBase64Pdf: `data:image/png;base64,${t.qrCodeBuffer.toString('base64')}`,
        })),
      };

      const emailHtml = compiledTicket(templateData);
      const pdfHtml = compiledPdf(templateData);

      const browser = await this.getBrowser();
      const page = await browser.newPage();

      let pdfBuffer: Buffer;

      try {
        await page.setContent(pdfHtml, { waitUntil: 'networkidle0' });

        const pdfUint8Array = await page.pdf({
          format: 'A4',
          printBackground: true,
        });

        pdfBuffer = Buffer.from(pdfUint8Array);
      } finally {
        await page.close();
      }

      const attachments = [
        {
          filename: 'ingressos_evento.pdf',
          content: pdfBuffer,
        },
      ];

      const { data, error } = await this.resend.emails.send({
        from: this.mailFrom,
        to: [to],
        subject: `🎟️ Sua compra para ${eventName} está confirmada!`,
        html: emailHtml,
        attachments,
      });

      if (error) {
        throw new Error(error.message);
      }

      this.logger.log(
        `E-mail com lote em PDF enviado com sucesso! ID: ${data?.id}`,
      );
      return true;
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Erro desconhecido ao processar e-mail';
      this.logger.error(
        `Falha ao enviar e-mail com PDF para ${to}: ${message}`,
      );

      throw new InternalServerErrorException(
        'Não foi possível enviar os ingressos.',
      );
    }
  }

  async sendDeletionWarningEmail(
    to: string,
    userName: string,
  ): Promise<boolean> {
    try {
      let compiledTemplate: handlebars.TemplateDelegate;

      try {
        compiledTemplate = await this.getCompiledTemplate(
          'deletion-warning.hbs',
        );
      } catch {
        compiledTemplate = handlebars.compile(
          DELETION_WARNING_FALLBACK_TEMPLATE,
        );
      }

      const compiledHtml = compiledTemplate({ userName });

      const { data, error } = await this.resend.emails.send({
        from: this.mailFrom,
        to: [to],
        subject: '⚠️ Sua conta será deletada em 7 dias',
        html: compiledHtml,
      });

      if (error) {
        throw new Error(error.message);
      }

      this.logger.log(
        `E-mail de aviso de deleção enviado para ${to}! ID: ${data?.id}`,
      );
      return true;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erro desconhecido';
      this.logger.error(
        `Falha ao enviar e-mail de aviso para ${to}: ${message}`,
      );
      return false;
    }
  }
}
