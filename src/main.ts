import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true, // nestjs-pino가 준비될 때까지 로그 버퍼링
  });

  // ─── nestjs-pino Logger 연결 ───
  app.useLogger(app.get(Logger));

  const configService = app.get(ConfigService);
  const isProduction = configService.get<boolean>('app.isProduction');
  const cookieSecret = configService.get<string>('app.cookieSecret', '');

  app.use(cookieParser(cookieSecret || undefined));
  const apiPrefix = configService.get<string>('app.apiPrefix', 'api/v1');
  const port = configService.get<number>('app.port', 3000);
  const corsOrigins = configService.get<string[]>('app.corsOrigins', [
    'http://localhost:3000',
  ]);

  // ─── API 전역 접두사 ───
  app.setGlobalPrefix(apiPrefix, {
    exclude: ['health'], // /health는 접두사 없이
  });

  // ─── Helmet (HTTP 보안 헤더) ───
  app.use(
    helmet({
      contentSecurityPolicy: isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'https:'],
              connectSrc: ["'self'"],
            },
          }
        : false, // 개발 환경에서는 CSP 비활성화 (Swagger UI 허용)
      hsts: isProduction
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
      frameguard: { action: 'deny' },
      noSniff: true,
    }),
  );

  // ─── CORS 설정 ───
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // 서버간 요청이나 개발 도구는 origin이 없음
      if (!origin || corsOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS: 허용되지 않은 Origin입니다.'));
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    maxAge: 86400, // 24시간 preflight 캐시
  });

  // ─── 전역 ValidationPipe ───
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // DTO에 없는 속성 자동 제거
      forbidNonWhitelisted: true, // 허용되지 않은 속성이 있으면 400 에러
      transform: true, // 타입 자동 변환
      transformOptions: {
        enableImplicitConversion: true,
      },
      disableErrorMessages: isProduction, // 프로덕션에서 상세 에러 메시지 숨김
    }),
  );

  // ─── Swagger API 문서 (비프로덕션에서만) ───
  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('NestJS Template API')
      .setDescription('NestJS 프로덕션 백엔드 템플릿 API 문서')
      .setVersion('1.0.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'accessToken',
      )
      .addServer(`http://localhost:${port}`, '로컬 개발 서버')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api-docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  await app.listen(port);

  const logger = app.get(Logger);
  logger.log(
    `🚀 서버 시작: http://localhost:${port}/${apiPrefix}`,
    'Bootstrap',
  );
  if (!isProduction) {
    logger.log(`📚 Swagger UI: http://localhost:${port}/api-docs`, 'Bootstrap');
  }
}

bootstrap();
