import {
  IsUUID,
  IsInt,
  Min,
  IsArray,
  ArrayMinSize,
  IsString,
  IsNotEmpty,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateOrderDto {
  @ApiProperty({ description: 'ID do tipo de ingresso (TicketType)' })
  @IsUUID()
  ticketTypeId: string;

  @ApiProperty({ description: 'Quantidade de ingressos desejada', minimum: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiProperty({
    description:
      'Lista com o nome de cada participante (deve ter o mesmo tamanho da quantidade)',
    type: [String],
    example: ['Pedro Nieto', 'João Silva'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  attendees: string[];
}
