import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TicketMapper } from '@tickets/mappers/ticket.mapper';
import { TicketResponseDto } from '@tickets/dto/ticket-response.dto';
import { TicketsRepository } from '@tickets/repository/ticket.repository';
import { UserRole } from '@common/enums/role.enum';

@Injectable()
export class FindTicketUseCase {
  constructor(private readonly ticketsRepository: TicketsRepository) {}

  async execute(
    id: string,
    userId: string,
    role: UserRole,
  ): Promise<TicketResponseDto> {
    const ticket = await this.ticketsRepository.findByIdWithRelations(id);

    if (!ticket) {
      throw new NotFoundException('Ingresso não encontrado.');
    }

    const isOwner = ticket.user?.id === userId;
    const isOrganizer = ticket.ticketType?.event?.organizerId === userId;

    if (role !== UserRole.ADMIN && !isOwner && !isOrganizer) {
      throw new ForbiddenException(
        'Você não tem permissão para visualizar este ingresso.',
      );
    }

    return TicketMapper.toResponse(ticket);
  }
}
