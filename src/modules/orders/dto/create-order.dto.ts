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
  @IsNotEmpty({ message: 'O ID do lote de ingressos é obrigatório.' })
  @IsUUID('all', { message: 'O ID do lote deve ser um UUID válido.' })
  ticketTypeId!: string;

  @ApiProperty({ description: 'Quantidade de ingressos desejada', minimum: 1 })
  @IsNotEmpty({ message: 'A quantidade de ingressos é obrigatória.' })
  @IsInt({ message: 'A quantidade deve ser um número inteiro.' })
  @Min(1, { message: 'Você deve comprar pelo menos 1 ingresso.' })
  quantity!: number;

  @ApiProperty({
    description:
      'Lista com o nome de cada participante (deve ter o mesmo tamanho da quantidade)',
    type: [String],
    example: ['Pedro Nieto', 'João Silva'],
  })
  @IsNotEmpty({ message: 'A lista de participantes é obrigatória.' })
  @IsArray({
    message: 'Os participantes devem ser enviados em formato de lista (array).',
  })
  @ArrayMinSize(1, {
    message: 'É necessário informar pelo menos 1 participante.',
  })
  @IsString({
    each: true,
    message: 'O nome de cada participante deve ser um texto válido.',
  })
  @IsNotEmpty({
    each: true,
    message: 'O nome do participante não pode estar vazio.',
  })
  attendees!: string[];
}
