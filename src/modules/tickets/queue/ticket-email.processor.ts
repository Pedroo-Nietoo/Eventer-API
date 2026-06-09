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

      const eventStartDate = baseTicket.ticketType.event.eventStartDate;

      const eventDate = eventStartDate
        ? new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'short',
            timeZone: 'America/Sao_Paulo',
          }).format(new Date(eventStartDate))
        : 'Data a definir';

      const eventTime = eventStartDate
        ? new Intl.DateTimeFormat('pt-BR', {
            timeStyle: 'short',
            timeZone: 'America/Sao_Paulo',
          }).format(new Date(eventStartDate))
        : 'Hora a definir';

      const eventLocation =
        baseTicket.ticketType.event.locationName &&
        baseTicket.ticketType.event.address
          ? `${baseTicket.ticketType.event.locationName} - ${baseTicket.ticketType.event.address}`
          : 'Local a definir';

      const totalValue = Number(baseTicket.purchasePrice || 0) * tickets.length;
      const totalPrice = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(totalValue);

      await this.mailService.sendTicketsEmail(
        baseTicket.user.email,
        baseTicket.user.username,
        baseTicket.ticketType.event.title,
        eventDate,
        eventTime,
        eventLocation,
        totalPrice,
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
