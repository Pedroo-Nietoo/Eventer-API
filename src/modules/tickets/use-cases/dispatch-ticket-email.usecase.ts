import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { TicketTokenMapping } from '@common/interfaces/ticket-tokeng-mapping.interface';

@Injectable()
export class DispatchTicketEmailUseCase {
  private readonly logger = new Logger(DispatchTicketEmailUseCase.name);

  constructor(@InjectQueue('mail-queue') private readonly mailQueue: Queue) {}

  async execute(ticketsMapping: TicketTokenMapping[]): Promise<void> {
    if (!ticketsMapping.length) return;

    try {
      await this.mailQueue.add(
        'send-tickets-email',
        { tickets: ticketsMapping },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
          },
        },
      );

      this.logger.log(
        `Job de e-mail em lote enfileirado com sucesso. Total de ingressos: ${ticketsMapping.length}`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Erro desconhecido ao enfileirar e-mails';
      this.logger.error(
        `Falha ao colocar o lote de e-mails na fila: ${message}`,
      );
    }
  }
}
