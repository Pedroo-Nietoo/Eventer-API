import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsDateString,
  Min,
  Max,
  IsBoolean,
} from 'class-validator';

export class CreateEventDto {
  @ApiProperty({ example: 'Show da Virada 2026' })
  @IsString()
  title!: string;

  @ApiPropertyOptional({ example: 'show-da-virada' })
  @IsString()
  @IsOptional()
  slug?: string;

  @ApiProperty({ example: 'O maior evento do ano!' })
  @IsString()
  description!: string;

  @ApiProperty({ example: 'https://imagem.com/capa.png' })
  @IsString()
  coverImageUrl!: string;

  @ApiProperty({ example: false })
  @IsBoolean()
  isAgeRestricted!: boolean;

  @ApiProperty({ example: false })
  @IsBoolean()
  requiresDocument!: boolean;

  @ApiProperty({ example: '2026-12-31T21:00:00Z' })
  @IsDateString()
  eventStartDate!: Date;

  @ApiProperty({ example: '2026-12-31T23:59:00Z' })
  @IsDateString(
    {},
    { message: 'A data de término do evento deve ser uma data ISO válida.' },
  )
  eventEndDate!: Date;

  @ApiProperty({ example: 'Centro Multiuso' })
  @IsString({ message: 'O nome do local deve ser um texto.' })
  @IsNotEmpty({ message: 'O nome do local é obrigatório.' })
  locationName!: string;

  @ApiProperty({ example: 'Rua das Flores, 123' })
  @IsString({ message: 'O endereço deve ser um texto.' })
  @IsNotEmpty({ message: 'O endereço é obrigatório.' })
  address!: string;

  @ApiProperty({ example: -23.55052 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: -46.633308 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}
