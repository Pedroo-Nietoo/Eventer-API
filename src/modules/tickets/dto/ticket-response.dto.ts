import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TicketStatus } from '@tickets/entities/ticket.entity';

export class TicketEventResponseDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional()
  organizerId?: string;

  @ApiPropertyOptional()
  slug?: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional()
  coverImageUrl?: string;

  @ApiPropertyOptional()
  isAgeRestricted?: boolean;

  @ApiPropertyOptional()
  requiresDocument?: boolean;

  @ApiPropertyOptional()
  eventStartDate?: Date;

  @ApiPropertyOptional()
  eventEndDate?: Date;

  @ApiPropertyOptional()
  locationName?: string;

  @ApiPropertyOptional()
  address?: string;

  @ApiPropertyOptional()
  location?: any;

  @ApiPropertyOptional()
  createdAt?: Date;
}

export class TicketTypeNestedResponseDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional()
  name?: string;

  @ApiPropertyOptional()
  price?: number;

  @ApiPropertyOptional({ type: () => TicketEventResponseDto })
  event?: TicketEventResponseDto;
}

export class TicketUserResponseDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional()
  username?: string;

  @ApiPropertyOptional()
  email?: string;
}

export class TicketResponseDto {
  @ApiProperty({ example: 'f39b6f84-7e5d-4a1e-9b3b-1f0e5a6d7c8b' })
  id!: string;

  @ApiProperty({ description: 'Token que compõe o QR Code' })
  qrCode!: string;

  @ApiProperty({ enum: TicketStatus, example: TicketStatus.VALID })
  status!: TicketStatus;

  @ApiProperty({ example: 'Maria Oliveira' })
  attendeeName!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({ type: () => TicketUserResponseDto })
  user?: TicketUserResponseDto;

  @ApiPropertyOptional({ type: () => TicketTypeNestedResponseDto })
  ticketType?: TicketTypeNestedResponseDto;

  @ApiPropertyOptional({ example: 150.99 })
  purchasePrice?: number;
}
