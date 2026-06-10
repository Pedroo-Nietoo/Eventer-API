import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiCreatedResponse,
  ApiTags,
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiInternalServerErrorResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

export const SwaggerUploadController = {
  Main: () => applyDecorators(ApiTags('Uploads'), ApiBearerAuth()),

  GetPresignedUrl: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Gera uma Presigned URL (POST) para upload',
        description:
          'Gera uma URL e os campos (fields) necessários do AWS S3 para permitir um POST direto e seguro pelo front-end. Após o upload no S3 com sucesso, o front-end deve utilizar o valor de `finalUrl` como a propriedade da imagem (ex: coverImageUrl) ao criar a entidade.',
      }),
      ApiCreatedResponse({
        description: 'URLs geradas com sucesso.',
        schema: {
          type: 'object',
          properties: {
            presignedUrl: {
              type: 'string',
              description: 'URL base do S3 para fazer o POST do ficheiro.',
              example: 'https://eventer-api-bucket.s3.us-east-1.amazonaws.com',
            },
            fields: {
              type: 'object',
              description:
                'Campos de política de segurança exigidos pela AWS no FormData (ex: key, policy, signature).',
            },
            finalUrl: {
              type: 'string',
              description:
                'URL pública final do ficheiro via CloudFront (Envie isto para o backend criar o evento/perfil).',
              example: 'https://cdn.eventerapi.com/events/1234abcd.jpeg',
            },
          },
        },
      }),
      ApiBadRequestResponse({
        description: 'Dados de entrada inválidos (validação do DTO falhou).',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro ao gerar URL de upload temporária na AWS.',
      }),
    ),
};
