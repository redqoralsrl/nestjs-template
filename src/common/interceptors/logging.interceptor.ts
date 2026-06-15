import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { sanitizeForLog, sanitizeUrlForLog } from '../utils/log-sanitizer';

function hasBody(body: unknown): boolean {
  if (body === null || body === undefined) {
    return false;
  }

  if (typeof body === 'string') {
    return body.length > 0;
  }

  if (Array.isArray(body)) {
    return body.length > 0;
  }

  if (typeof body === 'object') {
    return Object.keys(body).length > 0;
  }

  return true;
}

function formatBodyForLog(body: unknown): string {
  if (!hasBody(body)) {
    return '';
  }

  return ` body=${JSON.stringify(sanitizeForLog(body))}`;
}

/**
 * HTTP 요청/응답 로깅 인터셉터.
 * 요청 메서드, URL, 상태 코드, 응답 시간을 기록합니다.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor<unknown, unknown> {
  private readonly logger = new Logger('HTTP');

  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const { method, url } = request;
    const safeUrl = sanitizeUrlForLog(url);
    const bodyLog = formatBodyForLog(
      (request as Request & { body?: unknown }).body,
    );
    const startTime = Date.now();

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    return next.handle().pipe(
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call
      tap({
        next: () => {
          const response = context.switchToHttp().getResponse<Response>();
          const duration = Date.now() - startTime;
          this.logger.log(
            `${method} ${safeUrl} → ${response.statusCode} (${duration}ms)${bodyLog}`,
          );
        },
        error: () => {
          const duration = Date.now() - startTime;
          this.logger.warn(
            `${method} ${safeUrl} → ERROR (${duration}ms)${bodyLog}`,
          );
        },
      }),
    );
  }
}
