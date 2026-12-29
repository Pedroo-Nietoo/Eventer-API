import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateTicketTypeDto } from './create-ticket-type.dto';

export class UpdateTicketTypeDto extends PartialType(
  OmitType(CreateTicketTypeDto, ['eventId'] as const),
) {}
