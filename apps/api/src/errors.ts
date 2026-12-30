import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { DataError, type DataErrorCode } from '@viertelstunde/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { reportError } from './monitoring.js';

export type ApiErrorCode =
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'STATEMENT_NOT_REPRODUCIBLE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

const STATUS: Record<ApiErrorCode, number> = {
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  STATEMENT_NOT_REPRODUCIBLE: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const PUBLIC_DATA_ERRORS: Partial<Record<DataErrorCode, ApiErrorCode>> = {
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
};

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof DataError) {
    const code = PUBLIC_DATA_ERRORS[error.code];
    if (code !== undefined) return new ApiError(code, error.message);
  }
  if (error instanceof HttpException && error.getStatus() === 404) {
    return new ApiError('NOT_FOUND', 'This address does not exist.');
  }
  if (error instanceof HttpException && error.getStatus() < 500) {
    return new ApiError('INVALID_INPUT', 'The request is not valid.');
  }
  return new ApiError('INTERNAL_ERROR', 'Something went wrong. Please try again later.');
}

/** Every error leaves as a stable code and a safe message, without a stack trace. */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  readonly #logger = new Logger('Api');

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const { code, message } = toApiError(error);
    if (code === 'INTERNAL_ERROR') {
      // The name only: driver messages can contain row values.
      this.#logger.error({
        request_id: request.id,
        route: request.routeOptions.url,
        params: request.params,
        error_name: error instanceof Error ? error.name : 'unknown',
      });
      const { demo } = request.params as { demo?: string };
      reportError(error, {
        request_id: request.id,
        route: request.routeOptions.url ?? 'unknown',
        demo: demo ?? 'none',
      });
    }
    void http
      .getResponse<FastifyReply>()
      .status(STATUS[code])
      .send({ error: { code, message, request_id: request.id } });
  }
}
