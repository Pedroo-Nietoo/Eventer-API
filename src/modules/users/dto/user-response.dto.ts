import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserResponseDto {
  @ApiProperty({ example: '3869a378-d6d3-43af-afdf-19df31e5392d' })
  id!: string;

  @ApiProperty({ example: 'johndoe' })
  username!: string;

  @ApiPropertyOptional({
    example: 'john@example.com',
    description:
      'Omitido em perfis públicos de EVENT_CREATOR quando o solicitante não é o próprio usuário nem ADMIN.',
  })
  email?: string;

  @ApiProperty({ example: 'https://avatar.com/user.png', nullable: true })
  profilePicture!: string;
}
