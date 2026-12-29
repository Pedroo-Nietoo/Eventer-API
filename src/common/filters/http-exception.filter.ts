import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';

interface ExtendedRequest extends Request {
  startTime?: number;
  user?: AuthenticatedUser & { sub?: string };
}

interface HttpExceptionResponse {
  message?: string | string[];
  error?: string;
}

interface ParsedException {
  status: number;
  message: string | string[];
  errorType: string;
  details?: string[];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  private static readonly SENSITIVE_KEYS = new Set([
    'password',
    'refresh_token',
    'refreshtoken',
    'token',
    'accesstoken',
    'access_token',
    'authorization',
  ]);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<ExtendedRequest>();

    const exceptionData = this.parseException(exception);
    const context = this.getErrorContext(request);
    const sanitizedUrl = this.sanitizeUrl(request.url);
    const durationMs = request.startTime
      ? Date.now() - request.startTime
      : null;
    const stack = exception instanceof Error ? exception.stack : undefined;

    const errorLogData = {
      event: 'http_request_error',
      method: request.method,
      url: sanitizedUrl,
      statusCode: exceptionData.status,
      durationMs,
      errorType: exceptionData.errorType,
      message: exceptionData.details || exceptionData.message,
      context,
    };

    if (exceptionData.status >= 500) {
      this.logger.error(JSON.stringify(errorLogData), stack);
    } else {
      this.logger.warn(JSON.stringify(errorLogData));
    }

    response.status(exceptionData.status).json({
      statusCode: exceptionData.status,
      error: exceptionData.errorType,
      message: exceptionData.message,
      details: exceptionData.details,
      timestamp: new Date().toISOString(),
      path: sanitizedUrl,
    });
  }

  private parseException(exception: unknown): ParsedException {
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = '';
    let errorType = 'InternalServerError';
    let details: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      const parsed = this.extractHttpExceptionData(res, exception.name);

      message = parsed.message ?? '';
      errorType = parsed.errorType || exception.name;
      details = parsed.details;
    }

    message = this.applyDefaultStatusMessages(status, message);

    return { status, message, errorType, details };
  }

  private extractHttpExceptionData(res: string | object, defaultName: string) {
    if (typeof res === 'string') {
      return { message: res, errorType: defaultName };
    }

    const typedRes = res as HttpExceptionResponse;
    const isValidationError = Array.isArray(typedRes.message);

    return {
      message: isValidationError
        ? 'Erro de validação nos dados enviados.'
        : typedRes.message,
      details: isValidationError ? (typedRes.message as string[]) : undefined,
      errorType: typedRes.error || defaultName,
    };
  }

  private applyDefaultStatusMessages(
    status: number,
    currentMessage: string | string[],
  ): string | string[] {
    const errorMappings: Record<number, string> = {
      [HttpStatus.UNAUTHORIZED]: 'Acesso negado. Autenticação necessária.',
      [HttpStatus.FORBIDDEN]:
        'Você não tem permissão para acessar este recurso.',
      [HttpStatus.TOO_MANY_REQUESTS]:
        'Excesso de requisições realizadas. Por favor, tente novamente mais tarde.',
      [HttpStatus.INTERNAL_SERVER_ERROR]: 'Erro interno no servidor.',
    };

    const isEmpty =
      !currentMessage ||
      (typeof currentMessage === 'string' && currentMessage.trim() === '');
    return isEmpty
      ? errorMappings[status] || 'Erro inesperado.'
      : currentMessage;
  }

  private getErrorContext(request: ExtendedRequest) {
    return {
      body: this.getSanitizedObject(request.body as unknown),
      query: this.getSanitizedObject(request.query as unknown),
      params: this.getEmptyAsUndefined(request.params as unknown),
      userId: request.user?.sub || request.user?.id || 'Unauthenticated',
      clientIp: request.ip,
    };
  }

  private getSanitizedObject(
    obj: unknown,
  ): Record<string, unknown> | undefined {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return undefined;
    }

    const record = obj as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
      sanitized[key] = HttpExceptionFilter.SENSITIVE_KEYS.has(key.toLowerCase())
        ? '***Omitted***'
        : value;
    }

    return Object.keys(sanitized).length > 0 ? sanitized : undefined;
  }

  private sanitizeUrl(url: string): string {
    const queryIndex = url.indexOf('?');
    if (queryIndex === -1) {
      return url;
    }

    const path = url.slice(0, queryIndex);
    const searchParams = new URLSearchParams(url.slice(queryIndex + 1));

    for (const key of Array.from(searchParams.keys())) {
      if (HttpExceptionFilter.SENSITIVE_KEYS.has(key.toLowerCase())) {
        searchParams.set(key, '***Omitted***');
      }
    }

    return `${path}?${searchParams.toString()}`;
  }

  private getEmptyAsUndefined(
    obj: unknown,
  ): Record<string, unknown> | undefined {
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      const record = obj as Record<string, unknown>;
      return Object.keys(record).length > 0 ? record : undefined;
    }
    return undefined;
  }
}
