import { IsOptional, IsInt, Min, Max, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'A página deve ser um número inteiro.' })
  @Min(1, { message: 'A página mínima é 1.' })
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'O limite deve ser um número inteiro.' })
  @Min(1, { message: 'O limite mínimo por página é 1.' })
  @Max(100, { message: 'O limite máximo por página é 100.' })
  limit?: number = 10;

  @IsOptional()
  @IsString({ message: 'O termo de busca deve ser um texto.' })
  q?: string;
}
