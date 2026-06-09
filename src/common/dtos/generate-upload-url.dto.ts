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
  @IsString()
  @IsNotEmpty()
  @Matches(/\.(jpg|jpeg|png|webp)$/i, {
    message: 'Extensão de ficheiro não permitida. Use jpg, png ou webp.',
  })
  fileName: string;

  @ApiProperty({ enum: AllowedMimeTypes, description: 'Tipo MIME do ficheiro' })
  @IsEnum(AllowedMimeTypes, { message: 'Tipo MIME não suportado.' })
  contentType: string;

  @ApiProperty({ enum: AllowedFolders })
  @IsEnum(AllowedFolders)
  folder: AllowedFolders;
}
