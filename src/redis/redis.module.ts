import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';
import { RedisService } from './redis.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const client = new Redis({
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          password: config.get<string>('redis.password') || undefined,
          lazyConnect: true,
          retryStrategy: (times: number) => {
            if (times > 3) {
              return null; // 3번 시도 후 포기
            }
            return Math.min(times * 200, 2000);
          },
        });

        client.on('error', (err: Error) => {
          console.error('[Redis] Connection error:', err.message);
        });

        client.on('connect', () => {
          console.log('[Redis] Connected successfully');
        });

        try {
          await client.connect();
        } catch (err) {
          console.warn(
            '[Redis] Initial connection failed, will retry:',
            (err as Error).message,
          );
        }

        return client;
      },
    },
    RedisService,
  ],
  exports: [REDIS_CLIENT, RedisService],
})
export class RedisModule {}
