// auth.swagger.ts
import { LoginResponseDto } from '@auth/dto/login-response.dto';
import { LoginDto } from '@auth/dto/login.dto';
import { RefreshTokenDto } from '@auth/dto/refresh-token.dto';
import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiTags,
  ApiBody,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';

export const SwaggerAuthController = {
  Main: () => applyDecorators(ApiTags('Auth')),

  Login: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Realiza o login do usuário',
        description:
          'Gera tokens opacos (access e refresh) após validar credenciais.',
      }),
      ApiBody({ type: LoginDto }),
      ApiOkResponse({
        description: 'Login realizado com sucesso.',
        type: LoginResponseDto,
      }),
      ApiUnauthorizedResponse({
        description: 'E-mail ou senha incorretos.',
      }),
    ),

  Refresh: () =>
    applyDecorators(
      ApiOperation({
        summary: 'Renova a sessão do usuário',
        description:
          'Recebe o refresh_token, invalida o antigo e gera um novo par de tokens.',
      }),
      ApiBody({ type: RefreshTokenDto }),
      ApiOkResponse({
        description: 'Tokens renovados com sucesso.',
        type: LoginResponseDto,
      }),
      ApiUnauthorizedResponse({
        description: 'Refresh token inválido, expirado ou acesso revogado.',
      }),
    ),

  Logout: () =>
    applyDecorators(
      ApiBearerAuth(),
      ApiOperation({
        summary: 'Encerra a sessão atual',
        description:
          'Remove todos os índices da sessão no Redis (access e refresh).',
      }),
      ApiNoContentResponse({
        description: 'Logout efetuado com sucesso.',
      }),
      ApiUnauthorizedResponse({
        description: 'Acesso negado. Token ausente ou inválido.',
      }),
      ApiInternalServerErrorResponse({
        description: 'Erro interno do servidor ao tentar remover a sessão.',
      }),
    ),
};
