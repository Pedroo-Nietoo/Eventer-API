import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  Min,
  IsUUID,
} from 'class-validator';

export class CreateTicketTypeDto {
  @ApiProperty({ example: 'Lote VIP' })
  @IsNotEmpty({ message: 'O nome do lote é obrigatório.' })
  @IsString({ message: 'O nome do lote deve ser um texto válido.' })
  name!: string;

  @ApiPropertyOptional({ example: 'Entrada prioritária e brindes.' })
  @IsOptional()
  @IsString({ message: 'A descrição do lote deve ser um texto válido.' })
  description?: string;

  @ApiProperty({ example: 250.99 })
  @IsNotEmpty({ message: 'O preço do lote é obrigatório.' })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    {
      message:
        'O preço deve ser um número válido com, no máximo, duas casas decimais.',
    },
  )
  @Min(0, { message: 'O preço não pode ser um valor negativo.' })
  price!: number;

  @ApiProperty({ example: 50 })
  @IsNotEmpty({ message: 'A quantidade total de ingressos é obrigatória.' })
  @IsInt({ message: 'A quantidade total deve ser um número inteiro.' })
  @Min(1, { message: 'A quantidade total deve ser de pelo menos 1 ingresso.' })
  totalQuantity!: number;

  @ApiProperty({ example: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11' })
  @IsNotEmpty({ message: 'O ID do evento é obrigatório.' })
  @IsUUID('all', { message: 'O ID do evento fornecido não é um UUID válido.' })
  eventId!: string;
}
