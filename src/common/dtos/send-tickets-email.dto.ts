import { IsArray, IsEmail, IsString } from 'class-validator';
import { TicketMailData } from '@common/interfaces/ticket-mail-data.interface';

export class SendTicketsEmailDto {
  @IsEmail()
  to!: string;

  @IsString()
  userName!: string;

  @IsString()
  eventName!: string;

  @IsString()
  eventDate!: string;

  @IsString()
  eventTime!: string;

  @IsString()
  eventLocation!: string;

  @IsString()
  totalPrice!: string;

  @IsArray()
  tickets!: TicketMailData[];
}
