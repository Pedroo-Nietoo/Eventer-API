import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiTags,
  ApiBearerAuth,
  ApiSecurity,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiExtraModels,
  getSchemaPath,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { OrderResponseDto } from '@orders/dto/order-response.dto';

export const SwaggerOrderController = {
  Main: () => applyDecorators(ApiTags('Orders'), ApiBearerAuth()),

  Create: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Cria um novo pedido',
        description:
          'Inicia o processo de compra, verifica a disponibilidade do ingresso e gera uma sessão de checkout no Stripe.',
      }),
      ApiCreatedResponse({
        description:
          'Pedido salvo com status PENDING e sessão do Stripe criada.',
        schema: {
          type: 'object',
          properties: {
            orderId: {
              type: 'string',
              example: '123e4567-e89b-12d3-a456-426614174000',
            },
            checkoutUrl: {
              type: 'string',
              example: 'https://checkout.stripe.com/c/pay/cs_test_a1B2c3...',
            },
          },
        },
      }),
      ApiBadRequestResponse({
        description: 'Dados de entrada inválidos ou quantidade indisponível.',
      }),
      ApiNotFoundResponse({ description: 'Lote de ingressos não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiInternalServerErrorResponse({
        description:
          'Erro interno ao processar a compra ou comunicar com Stripe.',
      }),
    ),

  Webhook: () =>
    applyDecorators(
      ApiSecurity({}),
      ApiOperation({
        summary: 'Webhook do Stripe',
        description:
          'Endpoint público (não requer Bearer JWT; validado via header `stripe-signature`) para receber eventos do Stripe (`checkout.session.completed` e `checkout.session.expired`). Reentregas do mesmo evento são deduplicadas via `jobId` na fila.',
      }),
      ApiCreatedResponse({
        description:
          'Evento processado e encaminhado para a respectiva fila com sucesso.',
      }),
      ApiBadRequestResponse({
        description: 'Assinatura inválida ou ausente.',
      }),
    ),

  FindAll: () =>
    applyDecorators(
      ApiExtraModels(OrderResponseDto),
      ApiOperation({ summary: 'Lista pedidos paginados' }),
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
          'Lista recuperada. Administradores veem todos os pedidos, usuários veem apenas os próprios.',
        schema: {
          properties: {
            data: {
              type: 'array',
              items: { $ref: getSchemaPath(OrderResponseDto) },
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
      ApiOperation({ summary: 'Busca um pedido por ID' }),
      ApiOkResponse({ type: OrderResponseDto }),
      ApiNotFoundResponse({ description: 'Pedido não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description: 'Acesso negado. Sem permissão para acessar o recurso.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Update: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Atualiza dados do pedido',
        description:
          'Atualiza informações do pedido de forma transacional com lock pessimista e validação de transições de status.\n\n' +
          '**Transições permitidas:**\n' +
          '- `PENDING` → `PAID`, `CANCELLED`, `EXPIRED` ou `FAILED` (em `CANCELLED`/`EXPIRED`/`FAILED`, o estoque é devolvido atomicamente; a transição manual `PENDING` → `PAID` altera apenas o status e não dispara emissão automática de ingressos).\n' +
          '- `PAID` → `CANCELLED` ou `REFUNDED` (bloqueado com `409 Conflict` se houver ingressos `USED`; caso contrário, cancela até `order.quantity` ingressos `VALID` mais antigos do mesmo usuário/lote — limitação residual enquanto `Ticket` não possui `order_id` — e devolve o estoque atomicamente).\n' +
          '- `CANCELLED`, `EXPIRED`, `FAILED` e `REFUNDED` são estados terminais e não permitem novas transições (reativação bloqueada com `409 Conflict`).',
      }),
      ApiOkResponse({ type: OrderResponseDto }),
      ApiConflictResponse({
        description:
          'Transição de status inválida, pedido alterado concorrentemente ou tentativa de cancelar/reembolsar pedido com ingressos já utilizados.',
      }),
      ApiNotFoundResponse({ description: 'Pedido não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description: 'Acesso negado. Sem permissão para acessar o recurso.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Delete: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Remove um pedido',
        description:
          'Marca o pedido como removido no banco de dados sem deletar o registro fisicamente.',
      }),
      ApiNoContentResponse({ description: 'Pedido removido com sucesso.' }),
      ApiNotFoundResponse({ description: 'Pedido não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description: 'Acesso negado. Sem permissão para acessar o recurso.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),
};
