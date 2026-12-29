import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class ValidateTicketDto {
  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description: 'Token contido no QR Code do ingresso',
  })
  @IsNotEmpty({ message: 'O token do QR Code é obrigatório.' })
  @IsString({ message: 'O token do QR Code deve ser um texto válido.' })
  qrCode!: string;
}
