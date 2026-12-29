import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    example: 'd0a5b8c... (hex string gerada)',
    description: 'Token de renovação (refresh_token) salvo no dispositivo',
  })
  @IsString({ message: 'O refresh_token deve ser um texto válido.' })
  @IsNotEmpty({ message: 'O refresh_token é obrigatório.' })
  refresh_token!: string;
}
