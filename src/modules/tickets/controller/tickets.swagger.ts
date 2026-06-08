import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiTags,
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiExtraModels,
  getSchemaPath,
  ApiQuery,
} from '@nestjs/swagger';
import { TicketResponseDto } from '@tickets/dto/ticket-response.dto';
import { ValidateTicketResponseDto } from '@tickets/dto/validate-ticket-response.dto';

export const SwaggerTicketController = {
  Main: () => applyDecorators(ApiTags('Tickets'), ApiBearerAuth()),

  Create: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Emite um ou mais ingressos',
        description:
          'Cria o(s) ingresso(s) em lote, abate do estoque e envia e-mail com o(s) QR Code(s).',
      }),
      ApiCreatedResponse({
        description: 'Ingresso(s) emitido(s) com sucesso.',
        type: [TicketResponseDto],
      }),
      ApiBadRequestResponse({
        description: 'Lote esgotado ou dados inválidos.',
      }),
      ApiNotFoundResponse({ description: 'Usuário ou Lote não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Apenas Administradores e o Organizador do evento podem emitir ingressos avulsos.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno no servidor.',
      }),
    ),

  Validate: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Valida um QR Code',
        description: 'Valida o JWT do QR Code e marca como USED.',
      }),
      ApiOkResponse({
        description: 'Resultado da validação.',
        type: ValidateTicketResponseDto,
      }),
      ApiBadRequestResponse({
        description: 'QR Code inválido ou já utilizado/cancelado.',
      }),
      ApiNotFoundResponse({ description: 'Ingresso não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Apenas Administradores e o Organizador do evento podem validar os ingressos.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  FindAll: () =>
    applyDecorators(
      ApiExtraModels(TicketResponseDto),
      ApiOperation({ summary: 'Lista ingressos paginados' }),
      ApiQuery({
        name: 'page',
        type: Number,
        required: false,
        description: 'Número da página (padrão: 1)',
        example: 1,
      }),
      ApiQuery({
        name: 'limit',
        type: Number,
        required: false,
        description: 'Itens por página (padrão: 20)',
        example: 20,
      }),
      ApiOkResponse({
        description:
          'Lista recuperada. Administradores veem todos os ingressos, usuários veem apenas os próprios.',
        schema: {
          properties: {
            data: {
              type: 'array',
              items: { $ref: getSchemaPath(TicketResponseDto) },
            },
            meta: {
              type: 'object',
              properties: {
                totalItems: { type: 'number' },
                itemCount: { type: 'number' },
                itemsPerPage: { type: 'number' },
                totalPages: { type: 'number' },
                currentPage: { type: 'number' },
              },
            },
          },
        },
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  FindOne: () =>
    applyDecorators(
      ApiOperation({ summary: 'Busca um ingresso por ID' }),
      ApiOkResponse({ type: TicketResponseDto }),
      ApiNotFoundResponse({ description: 'Ingresso não encontrado.' }),
      ApiBadRequestResponse({ description: 'UUID inválido.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Você não é o dono do ingresso, organizador do evento, nem um Administrador.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Update: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Atualiza um ingresso',
        description: 'Altera status ou troca lote com gestão de estoque.',
      }),
      ApiOkResponse({ type: TicketResponseDto }),
      ApiBadRequestResponse({
        description: 'Estoque insuficiente ou erro na atualização.',
      }),
      ApiNotFoundResponse({
        description: 'Ingresso ou novo lote não encontrado.',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Você não é o dono do ingresso, organizador do evento, nem um Administrador.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Delete: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Cancela um ingresso',
        description: 'Marca como cancelado e devolve vaga ao estoque.',
      }),
      ApiNoContentResponse({ description: 'Cancelado com sucesso.' }),
      ApiBadRequestResponse({
        description: 'Ingresso já utilizado ou cancelado.',
      }),
      ApiNotFoundResponse({ description: 'Ingresso não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Você não é o dono do ingresso, organizador do evento, nem um Administrador.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),
};
