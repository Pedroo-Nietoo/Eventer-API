import { IsEnum, IsString, IsNotEmpty, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum AllowedMimeTypes {
  JPEG = 'image/jpeg',
  PNG = 'image/png',
  WEBP = 'image/webp',
}

export enum AllowedFolders {
  USERS = 'users',
  EVENTS = 'events',
}

export class GenerateUploadUrlDto {
  @ApiProperty({
    example: 'banner.jpg',
    description: 'Nome original do ficheiro',
  })
  @IsNotEmpty({ message: 'O nome do arquivo é obrigatório.' })
  @IsString({ message: 'O nome do arquivo deve ser um texto válido.' })
  @Matches(/\.(jpg|jpeg|png|webp)$/i, {
    message: 'Extensão de ficheiro não permitida. Use jpg, png ou webp.',
  })
  fileName: string;

  @ApiProperty({
    enum: AllowedMimeTypes,
    description: 'Tipo MIME do ficheiro',
  })
  @IsNotEmpty({ message: 'O tipo MIME do arquivo é obrigatório.' })
  @IsEnum(AllowedMimeTypes, {
    message: 'Tipo MIME não suportado.',
  })
  contentType: string;

  @ApiProperty({
    enum: AllowedFolders,
  })
  @IsNotEmpty({ message: 'A pasta de destino é obrigatória.' })
  @IsEnum(AllowedFolders, {
    message: 'Pasta de destino não suportada.',
  })
  folder: AllowedFolders;
}
