import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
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

  @ApiPropertyOptional({ example: '2026-12-31T23:59:00Z' })
  @IsDateString()
  @IsOptional()
  eventEndDate!: Date;

  @ApiPropertyOptional({ example: 'Centro Multiuso' })
  @IsString()
  @IsOptional()
  locationName!: string;

  @ApiPropertyOptional({ example: 'Rua das Flores, 123' })
  @IsString()
  @IsOptional()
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
