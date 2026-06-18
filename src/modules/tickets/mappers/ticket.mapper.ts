import { Ticket } from '@tickets/entities/ticket.entity';
import { TicketResponseDto } from '@tickets/dto/ticket-response.dto';

export class TicketMapper {
  static toResponse(entity: Ticket): TicketResponseDto {
    return {
      id: entity.id,
      qrCode: entity.qrCode,
      status: entity.status,
      attendeeName: entity.attendeeName,
      createdAt: entity.createdAt,
      user: entity.user
        ? {
            id: entity.user.id,
            username: entity.user.username,
            email: entity.user.email,
          }
        : undefined,
      ticketType: entity.ticketType
        ? {
            id: entity.ticketType.id,
            name: entity.ticketType.name,
            price: entity.ticketType.price,
            event: entity.ticketType.event
              ? {
                  id: entity.ticketType.event.id,
                  organizerId: entity.ticketType.event.organizerId,
                  slug: entity.ticketType.event.slug,
                  title: entity.ticketType.event.title,
                  description: entity.ticketType.event.description,
                  coverImageUrl: entity.ticketType.event.coverImageUrl,
                  isAgeRestricted: entity.ticketType.event.isAgeRestricted,
                  requiresDocument: entity.ticketType.event.requiresDocument,
                  eventStartDate: entity.ticketType.event.eventStartDate,
                  eventEndDate: entity.ticketType.event.eventEndDate,
                  locationName: entity.ticketType.event.locationName,
                  address: entity.ticketType.event.address,
                  location: entity.ticketType.event.location,
                  createdAt: entity.ticketType.event.createdAt,
                }
              : undefined,
          }
        : undefined,
      purchasePrice: entity.purchasePrice,
    };
  }

  static toResponseList(entities: Ticket[]): TicketResponseDto[] {
    return entities.map((entity) => this.toResponse(entity));
  }
}
