import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiTags,
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiConflictResponse,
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
        description:
          'Valida o JWT do QR Code e marca atomicamente o ingresso VALID como USED durante o período do evento. Apenas Administradores e o Organizador do evento podem validar ingressos.',
      }),
      ApiOkResponse({
        description: 'Resultado da validação.',
        type: ValidateTicketResponseDto,
      }),
      ApiBadRequestResponse({
        description:
          'QR Code inválido, fora do período do evento, ou ingresso já utilizado/cancelado.',
      }),
      ApiConflictResponse({
        description:
          'Conflito concorrente: este ingresso já foi utilizado ou cancelado.',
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
        description:
          'Altera status ou troca lote com gestão de estoque unificada. Apenas Administradores e o Organizador do evento podem atualizar ingressos (o comprador não pode alterar status ou lote). Ingressos com status USED não podem ser reativados, cancelados ou ter seu lote alterado. Ingressos CANCELLED não podem ser marcados como USED.',
      }),
      ApiOkResponse({ type: TicketResponseDto }),
      ApiBadRequestResponse({
        description:
          'Estoque insuficiente, transferência entre eventos diferentes ou erro na atualização.',
      }),
      ApiConflictResponse({
        description:
          'Transição de status inválida: não é possível alterar um ingresso já utilizado (USED) nem marcar um ingresso cancelado (CANCELLED) como utilizado (USED).',
      }),
      ApiNotFoundResponse({
        description: 'Ingresso ou novo lote não encontrado.',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Apenas Administradores ou o Organizador do evento podem alterar este ingresso.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Delete: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Cancela um ingresso',
        description:
          'Marca atomicamente um ingresso VALID como CANCELLED e devolve 1 vaga ao estoque. Pode ser realizado pelo dono do ingresso, Organizador do evento ou Administrador. Ingressos USED ou CANCELLED não podem ser cancelados.',
      }),
      ApiNoContentResponse({ description: 'Cancelado com sucesso.' }),
      ApiBadRequestResponse({
        description: 'Ingresso já utilizado ou cancelado.',
      }),
      ApiConflictResponse({
        description:
          'Conflito concorrente: este ingresso já foi cancelado ou utilizado.',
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
