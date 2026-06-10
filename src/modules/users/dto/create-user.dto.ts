import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import {
  IsString,
  IsEmail,
  IsNotEmpty,
  MinLength,
  MaxLength,
  IsOptional,
  IsUrl,
  IsEnum,
} from 'class-validator';
import { UserRole } from '@common/enums/role.enum';

export class CreateUserDto {
  @ApiProperty({ example: 'johndoe', description: 'Nome único de usuário' })
  @IsNotEmpty({ message: 'O nome de usuário é obrigatório.' })
  @IsString({ message: 'O nome de usuário deve ser um texto válido.' })
  @MinLength(3, {
    message: 'O nome de usuário deve ter no mínimo 3 caracteres.',
  })
  @MaxLength(100, {
    message: 'O nome de usuário deve ter no máximo 100 caracteres.',
  })
  username: string;

  @ApiProperty({
    example: 'john@example.com',
    description: 'E-mail para login e notificações',
  })
  @IsNotEmpty({ message: 'O e-mail é obrigatório.' })
  @IsEmail({}, { message: 'Por favor, insira um e-mail válido.' })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.toLowerCase().trim() : value,
  )
  email: string;

  @ApiProperty({
    example: 'senha123',
    description: 'Senha do usuário (mínimo 6 caracteres)',
    minLength: 6,
  })
  @IsNotEmpty({ message: 'A senha é obrigatória.' })
  @IsString({ message: 'A senha deve ser um texto válido.' })
  @MinLength(6, { message: 'A senha deve conter no mínimo 6 caracteres.' })
  password: string;

  @ApiPropertyOptional({
    example: 'https://avatar.com/user.png',
    description: 'URL da foto de perfil',
  })
  @IsOptional()
  @IsUrl({}, { message: 'A foto de perfil deve ser uma URL válida.' })
  profilePicture?: string;

  @IsOptional()
  @IsEnum(UserRole, { message: 'O papel (role) fornecido é inválido.' })
  role?: UserRole;
}
