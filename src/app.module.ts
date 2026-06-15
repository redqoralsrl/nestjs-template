import { Module, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { appConfig } from './config/app.config';
import { databaseConfig } from './config/database.config';
import { jwtConfig } from './config/jwt.config';
import { redisConfig } from './config/redis.config';
import { validationSchema } from './config/validation.schema';
import { DatabaseModule } from './database/database.module';
import { TransactionModule } from './transaction/transaction.module';
import { RedisModule } from './redis/redis.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { AuthModule } from './auth/auth.module';
import { sanitizeUrlForLog } from './common/utils/log-sanitizer';
import { UserModule } from './user/user.module';
import { HealthModule } from './health/health.module';
import { CronModule } from './cron/cron.module';

@Module({
  imports: [
    // ─── 1. 환경변수 설정 (가장 먼저) ───
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
      load: [appConfig, databaseConfig, jwtConfig, redisConfig],
      validationSchema,
      validationOptions: {
        abortEarly: true,
        allowUnknown: true,
      },
    }),

    // ─── 2. 구조화된 로깅 (nestjs-pino) ───
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        forRoutes: [{ path: '/{*path}', method: RequestMethod.ALL }],
        pinoHttp: {
          level: config.get('app.isProduction') ? 'info' : 'debug',
          transport: config.get('app.isDevelopment')
            ? {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                  translateTime: 'yyyy-mm-dd HH:MM:ss',
                },
              }
            : undefined,
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              // 'res.headers["set-cookie"]',
            ],
            remove: true,
          },
          serializers: {
            req(req: {
              headers: any;
              method: string;
              url: string;
              id: string;
              query: string;
              params: string;
            }) {
              return {
                id: req.id,
                method: req.method,
                url: sanitizeUrlForLog(req.url),
                "sec-ch-ua-platform": req.headers["sec-ch-ua-platform"],
                // "user-agent": req.headers["user-agent"],
                query: req.query,
                params: req.params,
              };
            },
            res(res: { statusCode: number; responseTime: number }) {
              return {
                status: res.statusCode,
                responseTime: res.responseTime,
              };
            },
          },
        },
      }),
    }),

    // ─── 3. Rate Limiting (in-memory 기본, Redis로 교체 가능) ───
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.get<number>('THROTTLE_TTL', 60000),
            limit: config.get<number>('THROTTLE_LIMIT', 100),
          },
        ],
      }),
    }),

    // ─── 4. 스케줄러 (크론잡) ───
    ScheduleModule.forRoot(),

    // ─── 5. 인프라 모듈 (전역) ───
    DatabaseModule,
    TransactionModule, // @Global()
    RedisModule, // @Global()

    // ─── 6. 기능 모듈 ───
    AuthModule,
    UserModule,
    HealthModule,
    CronModule,
  ],

  providers: [
    // 전역 Guard: JWT 인증 (모든 라우트에 적용, @Public() 제외)
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // 전역 Guard: Rate Limiting
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // 전역 Filter: 예외 처리
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    // 전역 Interceptor: 응답 형식 통일
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    // 전역 Interceptor: HTTP 로깅
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
