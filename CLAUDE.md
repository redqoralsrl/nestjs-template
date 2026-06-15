# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## Commands

```bash
# 개발 서버 (watch mode)
npm run start:dev

# 빌드
npm run build

# 프로덕션 실행
npm run start:prod

# 테스트
npm run test                          # 전체 단위 테스트
npm run test:watch                    # watch mode
npm run test:cov                      # 커버리지
npx jest src/auth/auth.service.spec   # 단일 파일 실행

# 린트 / 포맷
npm run lint
npm run format

# 마이그레이션
npm run migration:generate -- -n CreateXxxTable -d src/database/data-source.ts
npm run migration:run
npm run migration:revert

# 인프라 (Docker 필요)
make docker-infra    # PostgreSQL + Redis 컨테이너만 시작 (개발용)
make docker-down
```

**환경 설정**: `.env.development`가 없으면 앱이 시작되지 않는다. `.env.example`을 복사하여 생성한다. `DB_SYNCHRONIZE=true`는 개발 환경에서만 허용.

---

## 아키텍처

### 레이어

```
Controller → Service → Repository → Entity (TypeORM)
```

각 레이어는 하위 레이어에만 의존한다. Service에서 직접 SQL을 쓰거나 Controller에서 Repository를 직접 호출하지 않는다.

### 글로벌 모듈

두 모듈이 `@Global()`로 등록되어 있어 어디서나 import 없이 주입 가능하다:
- `TransactionModule` → `TransactionContext`, `TransactionService`, `AdvisoryLockService`
- `RedisModule` → `RedisService`, `REDIS_CLIENT`

`ConfigModule`은 `isGlobal: true`로 등록되어 있다.

### 환경변수

`src/config/validation.schema.ts`의 Joi 스키마가 앱 시작 시 모든 환경변수를 검증한다. 새 환경변수를 추가하면 이 파일에도 추가해야 한다.

설정은 `registerAs()` 네임스페이스로 분리되어 있다:
- `ConfigService.get('app.port')` / `ConfigService.get('database.host')` / `ConfigService.get('jwt.accessSecret')` / `ConfigService.get('redis.host')`

---

## 핵심 패턴

### 트랜잭션

`AsyncLocalStorage` 기반. 서비스 메서드에 `EntityManager`를 파라미터로 전달하지 않는다.

**`@Transactional()` 데코레이터 사용 시 필수 조건**: 해당 서비스 클래스에 `public readonly transactionService: TransactionService` 필드가 존재해야 한다. 없으면 런타임 에러가 발생한다.

```typescript
@Injectable()
export class SomeService {
  public readonly transactionService: TransactionService; // 필수

  constructor(
    private readonly repo: SomeRepository,
    transactionService: TransactionService,
  ) {
    this.transactionService = transactionService;
  }

  @Transactional()
  async create(dto: CreateDto) { ... }

  // 격리 수준 지정 (READ COMMITTED | REPEATABLE READ | SERIALIZABLE | READ UNCOMMITTED)
  @Transactional({ isolationLevel: 'REPEATABLE READ' })
  async settle() { ... }

  // 수동 트랜잭션
  async manual() {
    await this.transactionService.runInTransaction(async () => { ... });
    // 격리 수준 수동 지정
    await this.transactionService.runInTransaction(async () => { ... }, {
      isolationLevel: 'SERIALIZABLE',
    });
  }
}
```

중첩 트랜잭션은 자동으로 처리된다 (이미 트랜잭션 내에 있으면 새 트랜잭션을 열지 않고 기존 것을 재사용). 중첩 시 `isolationLevel`은 무시되고 외부 트랜잭션의 격리 수준이 유지된다.

### Advisory Lock (분산 락)

PostgreSQL Advisory Lock 기반. `AdvisoryLockService`는 `TransactionModule`에 등록된 전역 서비스이므로 별도 import 없이 주입 가능하다.

**`@WithAdvisoryLock()` 데코레이터 사용 시 필수 조건**: 해당 서비스 클래스에 `public readonly advisoryLockService: AdvisoryLockService` 필드가 존재해야 한다.

```typescript
@Injectable()
export class SomeService {
  public readonly transactionService: TransactionService;
  public readonly advisoryLockService: AdvisoryLockService; // 필수

  constructor(
    transactionService: TransactionService,
    advisoryLockService: AdvisoryLockService,
  ) {
    this.transactionService = transactionService;
    this.advisoryLockService = advisoryLockService;
  }

  // 세션 수준 블로킹 락 (획득까지 대기)
  @WithAdvisoryLock(LockKey.ORDER.CREATE)
  @Transactional()
  async create(dto: CreateDto) { ... }

  // 논블로킹 락 (획득 불가 시 AdvisoryLockBusyException)
  async tryCreate() {
    await this.advisoryLockService.tryWithLock(LockKey.for('order', id), async () => { ... });
  }

  // 트랜잭션 수준 락 (트랜잭션 종료 시 자동 해제, 트랜잭션 내부에서만 호출)
  @Transactional()
  async process() {
    await this.advisoryLockService.withXactLock(LockKey.for('job', jobId), async () => { ... });
  }
}
```

락 키는 `src/transaction/lock-key.ts`의 `LockKey` 객체로 중앙 관리한다. 새 도메인을 추가하면 이 파일에 상수/함수를 추가한다.

```typescript
// lock-key.ts 확장 예시
export const LockKey = {
  USER: { REGISTER: 'lock:user:register', UPDATE: (id: string) => `lock:user:update:${id}` },
  ORDER: { CREATE: 'lock:order:create', SETTLE: (id: string) => `lock:order:settle:${id}` },
  for: (...parts: (string | number)[]) => `lock:${parts.join(':')}`,
};
```

### Repository

모든 Repository는 `BaseRepository<T>`를 상속한다. `this.repo`가 현재 트랜잭션 컨텍스트를 자동으로 인식한다.

```typescript
@Injectable()
export class SomeRepository extends BaseRepository<SomeEntity> {
  constructor(dataSource: DataSource, txContext: TransactionContext) {
    super(SomeEntity, dataSource, txContext);
  }
  // this.repo → 트랜잭션 중이면 트랜잭션 EntityManager, 아니면 기본 EntityManager
}
```

### 인증

모든 라우트에 전역 `JwtAuthGuard`가 적용된다. 인증이 필요 없는 엔드포인트에는 반드시 `@Public()`을 붙인다.

```typescript
@Public()
@Post('login')
async login() { ... }

// 인증된 사용자 주입
@Get('me')
getMe(@CurrentUser() user: JwtPayload) { ... }
```

### 응답 형식

모든 응답(성공/에러)은 통일된 구조를 따른다. `ResponseInterceptor`와 `GlobalExceptionFilter`가 자동으로 처리한다.

**성공 응답:**
```json
{
  "code": 200,
  "message": "Success",
  "error": null,
  "data": <원본 반환값>
}
```

**에러 응답:**
```json
{
  "code": 4xx|5xx,
  "message": "에러 메시지",
  "error": "에러 타입 (예: Bad Request, Not Found, Conflict)",
  "data": null
}
```

### TypeScript import 주의사항

`isolatedModules: true` + `emitDecoratorMetadata: true` 조합으로 인해, **데코레이터가 붙은 메서드의 파라미터 타입**으로 사용되는 인터페이스/타입은 반드시 `import type`으로 가져와야 한다. 그렇지 않으면 `TS1272` 컴파일 에러가 발생한다.

```typescript
// ❌ 컴파일 에러
import { Response } from 'express';

// ✅ 정상
import type { Response } from 'express';
```

---

## 새 도메인 모듈 추가 순서

1. `src/<domain>/entities/<domain>.entity.ts` — TypeORM 엔티티 (`@Entity`, `@PrimaryGeneratedColumn('uuid')`)
2. `src/<domain>/<domain>.repository.ts` — `BaseRepository<T>` 상속, constructor에서 `super(Entity, dataSource, txContext)` 호출
3. `src/<domain>/<domain>.service.ts` — `public readonly transactionService` 필드 포함
4. `src/<domain>/<domain>.controller.ts` — 인증 필요 시 `@ApiBearerAuth()`, 불필요 시 `@Public()`
5. `src/<domain>/<domain>.module.ts` — `TypeOrmModule.forFeature([Entity])` 포함
6. `src/app.module.ts`의 `imports` 배열에 추가
7. 마이그레이션 생성: `npm run migration:generate -- -n Create<Domain>Table -d src/database/data-source.ts`

---

## Rate Limiting

전역 기본값은 분당 100 요청. 엔드포인트별 오버라이드:

```typescript
@Throttle({ default: { ttl: 60000, limit: 5 } })  // 엄격하게
@SkipThrottle()                                     // 제외
```

`GET /health`는 `@SkipThrottle()`이 적용되어 있다.

---

## 크론잡

`src/cron/user-stats.cron.ts`에 `@Cron()` 메서드를 추가하면 된다. 실행 결과는 반드시 `this.logger.log()`로 기록하고, try/catch로 감싸 실패가 앱 전체에 영향을 주지 않도록 한다.

---

## 참고 문서

- `ARCHITECTURE.md` — 전체 아키텍처 다이어그램, 레이어별 책임, 요청 흐름, 기술 선택 근거
- `MONITORING.md` — 현재 헬스체크 구현 현황, 추후 추가 예정 항목(Prometheus, Sentry 등)
