import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { MailService } from '@services/mail/mail.service';
import { GenerateQrCodeImageService } from '@services/generate-qrcode-image.service';
import { SendTicketEmailJob } from '@common/interfaces/send-ticket-email-job.interface';

@Processor('mail-queue')
export class TicketEmailProcessor extends WorkerHost {
  private readonly logger = new Logger(TicketEmailProcessor.name);

  constructor(
    private readonly ticketsRepository: TicketsRepository,
    private readonly generateQrCodeImageService: GenerateQrCodeImageService,
    private readonly mailService: MailService,
  ) {
    super();
  }

  async process(job: Job<SendTicketEmailJob>): Promise<void> {
    const { tickets } = job.data;

    if (!tickets || tickets.length === 0) return;

    this.logger.log(
      `Iniciando processamento de e-mail para lote de ${tickets.length} ingressos...`,
    );

    const firstTicketId = tickets[0].ticketId;
    const baseTicket =
      await this.ticketsRepository.findByIdWithRelations(firstTicketId);

    if (!baseTicket?.user?.email) {
      this.logger.warn(
        `Tentativa de enviar e-mail para lote inválido ou sem e-mail atrelado.`,
      );
      return;
    }

    try {
      const ticketsData = await Promise.all(
        tickets.map(async (t) => {
          const qrCodeBuffer = await this.generateQrCodeImageService.execute(
            t.token,
          );
          return {
            ticketId: t.ticketId,
            ticketType: baseTicket.ticketType.name,
            attendeeName: t.attendeeName,
            qrCodeBuffer,
          };
        }),
      );

      await this.mailService.sendTicketsEmail(
        baseTicket.user.email,
        baseTicket.user.username,
        baseTicket.ticketType.event.title,
        ticketsData,
      );

      this.logger.log(
        `E-mail com lote de ${tickets.length} ingresso(s) enviado com sucesso para: ${baseTicket.user.email}`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Erro desconhecido ao disparar e-mail';
      this.logger.error(
        `Falha no worker ao disparar e-mail em lote: ${message}`,
      );
      throw error;
    }
  }
}
