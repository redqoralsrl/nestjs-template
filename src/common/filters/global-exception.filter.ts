import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError, EntityNotFoundError } from 'typeorm';

export interface ErrorResponse {
  code: number;
  message: string;
  error: string | null;
  data: null;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, message, error } = this.resolveException(exception);

    const errorResponse: ErrorResponse = {
      code: status,
      message,
      error,
      data: null,
    };

    if (status >= 500) {
      this.logger.error(
        `[${request.method}] ${request.url} → ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.warn(
        `[${request.method}] ${request.url} → ${status}: ${message}`,
      );
    }

    response.status(status).json(errorResponse);
  }

  private resolveException(exception: unknown): {
    status: number;
    message: string;
    error: string | null;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        return { status, message: res, error: null };
      }

      const resObj = res as Record<string, unknown>;
      const message = Array.isArray(resObj.message)
        ? (resObj.message as string[]).join(', ')
        : ((resObj.message as string) ?? exception.message);

      return {
        status,
        message,
        error: (resObj.error as string) ?? null,
      };
    }

    if (exception instanceof EntityNotFoundError) {
      return {
        status: HttpStatus.NOT_FOUND,
        message: '리소스를 찾을 수 없습니다.',
        error: 'Not Found',
      };
    }

    if (exception instanceof QueryFailedError) {
      const driverError = (exception as QueryFailedError & { code?: string }).code;

      if (driverError === '23505') {
        return {
          status: HttpStatus.CONFLICT,
          message: '이미 존재하는 데이터입니다.',
          error: 'Conflict',
        };
      }

      if (driverError === '23503') {
        return {
          status: HttpStatus.BAD_REQUEST,
          message: '참조하는 데이터가 존재하지 않습니다.',
          error: 'Bad Request',
        };
      }

      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: '데이터베이스 오류가 발생했습니다.',
        error: 'Database Error',
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: '서버 내부 오류가 발생했습니다.',
      error: 'Internal Server Error',
    };
  }
}
