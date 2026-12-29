import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_NEARBY_RADIUS_METERS = 5000;
export const MAX_NEARBY_RADIUS_METERS = 500000;

export class FindNearbyEventsDto {
  @ApiProperty({ description: 'Latitude', example: -23.55052 })
  @Type(() => Number)
  @IsNumber({}, { message: 'A latitude deve ser um número válido.' })
  @Min(-90, { message: 'A latitude mínima é -90.' })
  @Max(90, { message: 'A latitude máxima é 90.' })
  lat!: number;

  @ApiProperty({ description: 'Longitude', example: -46.633308 })
  @Type(() => Number)
  @IsNumber({}, { message: 'A longitude deve ser um número válido.' })
  @Min(-180, { message: 'A longitude mínima é -180.' })
  @Max(180, { message: 'A longitude máxima é 180.' })
  lng!: number;

  @ApiPropertyOptional({
    description: 'Raio de busca em metros (padrão: 5000, máximo: 500000)',
    example: 5000,
    default: DEFAULT_NEARBY_RADIUS_METERS,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'O raio deve ser um número válido.' })
  @Min(1, { message: 'O raio mínimo é 1 metro.' })
  @Max(MAX_NEARBY_RADIUS_METERS, {
    message: 'O raio máximo permitido é 500000 metros (500 km).',
  })
  radius?: number = DEFAULT_NEARBY_RADIUS_METERS;
}
