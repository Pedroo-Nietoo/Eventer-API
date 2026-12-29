import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiTags,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiExtraModels,
  getSchemaPath,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { UserResponseDto } from '@users/dto/user-response.dto';

export const SwaggerUserController = {
  Main: () => applyDecorators(ApiTags('Users'), ApiBearerAuth()),

  Create: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Cria um novo usuário (Público)',
        description:
          'Permite o registro de novos usuários no sistema. Rota pública: contas criadas por este endpoint recebem sempre o papel USER (qualquer campo role enviado é ignorado).',
      }),
      ApiCreatedResponse({
        description: 'Usuário criado com sucesso.',
        type: UserResponseDto,
      }),
      ApiConflictResponse({
        description: 'O e-mail informado já está em uso.',
      }),
      ApiBadRequestResponse({
        description: 'Dados de entrada inválidos (validação do DTO).',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  FindAll: () =>
    applyDecorators(
      ApiExtraModels(UserResponseDto),
      ApiOperation({
        summary: 'Lista usuários paginados',
        description:
          'Retorna uma lista de usuários. Usuários comuns e Criadores receberão apenas perfis de EVENT_CREATORS. Administradores receberão todos.',
      }),
      ApiQuery({
        name: 'page',
        type: Number,
        required: false,
        description: 'Página atual',
        example: 1,
      }),
      ApiQuery({
        name: 'limit',
        type: Number,
        required: false,
        description: 'Itens por página',
        example: 20,
      }),
      ApiOkResponse({
        description: 'Lista recuperada com sucesso.',
        schema: {
          properties: {
            data: {
              type: 'array',
              items: { $ref: getSchemaPath(UserResponseDto) },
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
    ),

  GetMe: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Busca o perfil do usuário logado',
        description:
          'Retorna os dados do próprio usuário autenticado com base no token Bearer ativo.',
      }),
      ApiOkResponse({ type: UserResponseDto }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  FindOne: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Busca o perfil de um usuário pelo ID',
        description:
          'Permite buscar o perfil de um EVENT_CREATOR ou o próprio perfil. ADMINs podem buscar o perfil de qualquer usuário.',
      }),
      ApiOkResponse({ type: UserResponseDto }),
      ApiNotFoundResponse({ description: 'Usuário não encontrado.' }),
      ApiForbiddenResponse({
        description:
          'Acesso negado ao tentar ver perfil de um usuário privado (USER).',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Update: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Atualiza dados do usuário',
        description:
          'Permite atualizar username, email ou senha. O sistema faz o re-hash da senha se ela for enviada.',
      }),
      ApiOkResponse({ type: UserResponseDto }),
      ApiNotFoundResponse({ description: 'Usuário não encontrado.' }),
      ApiConflictResponse({
        description: 'O novo e-mail já pertence a outro usuário.',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Você só pode atualizar o seu próprio perfil.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),

  Delete: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Remove um usuário',
        description:
          'Marca o usuário como removido no banco de dados sem deletar o registro fisicamente.',
      }),
      ApiNoContentResponse({ description: 'Usuário removido com sucesso.' }),
      ApiNotFoundResponse({ description: 'Usuário não encontrado.' }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Autenticação necessária.',
      }),
      ApiForbiddenResponse({
        description:
          'Acesso negado. Você só pode excluir o seu próprio perfil.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor.',
      }),
    ),
};
