import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { ValidateTicketResponseDto } from '@tickets/dto/validate-ticket-response.dto';
import { UserRole } from '@common/enums/role.enum';
import { Event } from '@events/entities/event.entity';

@Injectable()
export class ValidateTicketUseCase {
  constructor(
    private readonly ticketsRepository: TicketsRepository,
    private readonly dataSource: DataSource,
  ) {}

  async execute(
    qrCodeString: string,
    userId: string,
    role: UserRole,
  ): Promise<ValidateTicketResponseDto> {
    const ticket =
      await this.ticketsRepository.findByQrCodeWithRelations(qrCodeString);

    if (!ticket) {
      throw new NotFoundException(
        'Ingresso não encontrado ou QR Code inválido.',
      );
    }

    const event = ticket.ticketType?.event;

    if (role !== UserRole.ADMIN && event?.organizerId !== userId) {
      throw new ForbiddenException(
        'Apenas o organizador pode validar ingressos deste evento.',
      );
    }

    if (ticket.status === TicketStatus.USED)
      throw new BadRequestException('Este ingresso já foi utilizado.');
    if (ticket.status === TicketStatus.CANCELLED)
      throw new BadRequestException('Este ingresso está cancelado.');

    if (!event || !this.isEventActive(event)) {
      throw new BadRequestException(
        'Este ingresso não pode ser validado fora do período de duração do evento.',
      );
    }

    // Atualização condicional atômica para impedir dupla validação concorrente
    const result = await this.dataSource
      .getRepository(Ticket)
      .update(
        { id: ticket.id, status: TicketStatus.VALID },
        { status: TicketStatus.USED },
      );

    if (!result.affected) {
      throw new ConflictException(
        'Este ingresso já foi utilizado ou cancelado.',
      );
    }

    return {
      success: true,
      message: 'Ingresso validado com sucesso!',
      ticketData: {
        id: ticket.id,
        ticketTypeName: ticket.ticketType?.name,
      },
    };
  }

  private isEventActive(event: Event): boolean {
    const now = new Date();
    const isStarted = now >= event.eventStartDate;
    const isNotFinished = event.eventEndDate ? now <= event.eventEndDate : true;

    return isStarted && isNotFinished;
  }
}
