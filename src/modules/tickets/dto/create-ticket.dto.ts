import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, IsNotEmpty } from 'class-validator';

export class CreateTicketDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'ID do tipo de ingresso (lote)',
  })
  @IsNotEmpty({ message: 'O ID do lote (ticketTypeId) é obrigatório.' })
  @IsUUID('all', { message: 'O ID do lote deve ser um UUID válido.' })
  ticketTypeId!: string;

  @ApiProperty({
    example: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    description: 'ID do evento',
  })
  @IsNotEmpty({ message: 'O ID do evento (eventId) é obrigatório.' })
  @IsUUID('all', { message: 'O ID do evento deve ser um UUID válido.' })
  eventId!: string;
}
