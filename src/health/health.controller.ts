import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  DiskHealthIndicator,
  HealthCheck,
  HealthCheckService,
  MemoryHealthIndicator,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '../common/decorators/public.decorator';
import { RedisService } from '../redis/redis.service';

@ApiTags('Health')
@Controller('health')
@SkipThrottle()
@Public()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
    private readonly disk: DiskHealthIndicator,
    private readonly redisService: RedisService,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: '서버 헬스체크' })
  check() {
    return this.health.check([
      // DB 연결 상태
      () => this.db.pingCheck('database'),

      // Redis 연결 상태
      async () => {
        try {
          await this.redisService.ping();
          return { redis: { status: 'up' } };
        } catch {
          return { redis: { status: 'down' } };
        }
      },

      // 메모리 힙 사용량 (300MB 이하)
      () => this.memory.checkHeap('memory_heap', 300 * 1024 * 1024),

      // 메모리 RSS (500MB 이하)
      () => this.memory.checkRSS('memory_rss', 500 * 1024 * 1024),

      // 디스크 사용량 (80% 이하)
      () =>
        this.disk.checkStorage('storage', {
          path: '/',
          thresholdPercent: 0.8,
        }),
    ]);
  }
}
