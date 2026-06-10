import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as handlebars from 'handlebars';
import puppeteer from 'puppeteer';
import { TicketMailData } from '@common/interfaces/ticket-mail-data.interface';
import { SendTicketsEmailDto } from '@common/dtos/send-tickets-email.dto';

@Injectable()
export class MailService {
  private readonly resend: Resend;
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.resend = new Resend(apiKey);
  }

  async sendTicketsEmail(
    dto: SendTicketsEmailDto,
  ): Promise<boolean> {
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
      const ticketTemplatePath = path.join(
        __dirname,
        'templates',
        'ticket.hbs',
      );
      const pdfTemplatePath = path.join(__dirname, 'templates', 'pdf.hbs');

      const [ticketTemplateFile, pdfTemplateFile] = await Promise.all([
        fs.readFile(ticketTemplatePath, 'utf8'),
        fs.readFile(pdfTemplatePath, 'utf8'),
      ]);

      const compiledTicket = handlebars.compile(ticketTemplateFile);
      const compiledPdf = handlebars.compile(pdfTemplateFile);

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

      const browser = await puppeteer.launch({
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
      });

      let pdfBuffer: Buffer;

      try {
        const page = await browser.newPage();
        await page.setContent(pdfHtml, { waitUntil: 'networkidle0' });

        const pdfUint8Array = await page.pdf({
          format: 'A4',
          printBackground: true,
        });

        pdfBuffer = Buffer.from(pdfUint8Array);
      } finally {
        await browser.close();
      }

      const attachments = [
        {
          filename: 'ingressos_evento.pdf',
          content: pdfBuffer,
        },
      ];

      const { data, error } = await this.resend.emails.send({
        from: 'Ingressos API <onboarding@resend.dev>',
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
      const templatePath = path.join(
        __dirname,
        'templates',
        'deletion-warning.hbs',
      );
      let templateFile: string;

      try {
        templateFile = await fs.readFile(templatePath, 'utf8');
      } catch {
        templateFile = `
          <h2>Aviso de Exclusão de Conta</h2>
          <p>Olá, {{userName}},</p>
          <p>Gostaríamos de lembrar que a exclusão permanente da sua conta ocorrerá em 7 dias, conforme a sua solicitação.</p>
          <p>Caso tenha mudado de ideia e deseje cancelar este processo, você pode reativar o seu acesso a qualquer momento. Para isso, basta realizar o login normalmente em nosso sistema antes do término deste prazo.</p>
          <br>
          <p>Atenciosamente,<br>Equipe Eventer</p>
        `;
      }

      const compiledHtml = handlebars.compile(templateFile)({ userName });

      const { data, error } = await this.resend.emails.send({
        from: 'Eventer API <onboarding@resend.dev>',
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
