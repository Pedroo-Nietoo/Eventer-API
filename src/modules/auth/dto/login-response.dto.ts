import { ApiProperty } from '@nestjs/swagger';

export class LoginResponseDto {
  @ApiProperty({
    example: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j01234',
    description: 'Token opaco de acesso (Access Token) com vida curta',
  })
  access_token!: string;

  @ApiProperty({
    example:
      'f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j01234a1b2c3d4e5...',
    description: 'Token opaco de renovação (Refresh Token) com vida longa',
  })
  refresh_token!: string;
}
