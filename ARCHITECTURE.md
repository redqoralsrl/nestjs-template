# Architecture Guide

> NestJS v11 프로덕션 백엔드 템플릿의 아키텍처 설계 문서

---

## 목차

1. [전체 아키텍처 개요](#1-전체-아키텍처-개요)
2. [레이어 구조](#2-레이어-구조)
3. [디렉토리 구조 상세](#3-디렉토리-구조-상세)
4. [요청 처리 흐름](#4-요청-처리-흐름)
5. [트랜잭션 아키텍처](#5-트랜잭션-아키텍처)
   - [Advisory Lock 아키텍처](#5-1-advisory-lock-아키텍처)
6. [인증 아키텍처](#6-인증-아키텍처)
7. [보안 레이어](#7-보안-레이어)
8. [로깅 아키텍처](#8-로깅-아키텍처)
9. [모듈 의존성 그래프](#9-모듈-의존성-그래프)
10. [데이터베이스 스키마](#10-데이터베이스-스키마)
11. [크론잡 설계](#11-크론잡-설계)
12. [환경별 설정 전략](#12-환경별-설정-전략)
13. [새 기능 모듈 추가 가이드](#13-새-기능-모듈-추가-가이드)
14. [기술 선택 근거](#14-기술-선택-근거)

---

## 1. 전체 아키텍처 개요

```
┌─────────────────────────────────────────────────────────────────┐
│                          Client                                  │
│                  (Web / Mobile / API Client)                     │
└───────────────────────────┬─────────────────────────────────────┘
                            │ HTTP
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                    NestJS Application                            │
│                                                                  │
│  ┌──────────┐  ┌───────────┐  ┌──────────────┐  ┌───────────┐  │
│  │  Helmet  │  │   CORS    │  │ CookieParser │  │  Pino HTTP │  │
│  │(보안헤더) │  │(출처제한)  │  │  (쿠키파싱)  │  │  (HTTP로그)│  │
│  └──────────┘  └───────────┘  └──────────────┘  └───────────┘  │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                   Global Guards                          │    │
│  │  ┌─────────────────────┐  ┌──────────────────────────┐  │    │
│  │  │   JwtAuthGuard      │  │     ThrottlerGuard        │  │    │
│  │  │ (JWT 인증 전역 적용) │  │  (Rate Limiting 전역 적용)│  │    │
│  │  └─────────────────────┘  └──────────────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                   Global Interceptors                    │    │
│  │  ┌──────────────────────┐  ┌───────────────────────┐    │    │
│  │  │  ResponseInterceptor │  │  LoggingInterceptor   │    │    │
│  │  │  (응답 형식 통일)     │  │  (요청/응답 로깅)      │    │    │
│  │  └──────────────────────┘  └───────────────────────┘    │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐    │
│  │  Auth    │  │  User    │  │  Health  │  │    Cron      │    │
│  │ Module   │  │  Module  │  │  Module  │  │   Module     │    │
│  └──────────┘  └──────────┘  └──────────┘  └──────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              Global Exception Filter                     │    │
│  │           (모든 예외 → 통일된 에러 응답)                  │    │
│  └─────────────────────────────────────────────────────────┘    │
└──────────────────────────────┬──────────────────────────────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
     ┌──────────────┐  ┌────────────┐  ┌────────────────┐
     │  PostgreSQL  │  │   Redis    │  │  File System   │
     │  (TypeORM)   │  │ (ioredis)  │  │  (Pino logs)   │
     └──────────────┘  └────────────┘  └────────────────┘
```

---

## 2. 레이어 구조

NestJS의 표준 레이어 패턴을 따르되, Repository 패턴을 추가하여 데이터 접근 로직을 명확히 분리합니다.

```
┌─────────────────────────────────────────┐
│           Controller Layer              │  ← HTTP 요청/응답, DTO 검증
│  (auth.controller, health.controller)  │
└─────────────────┬───────────────────────┘
                  │ 의존
┌─────────────────▼───────────────────────┐
│            Service Layer                │  ← 비즈니스 로직, 트랜잭션 조율
│      (auth.service, user.service)       │
└─────────────────┬───────────────────────┘
                  │ 의존
┌─────────────────▼───────────────────────┐
│          Repository Layer               │  ← 데이터 접근, 쿼리 로직
│  (user.repository, BaseRepository<T>)  │
└─────────────────┬───────────────────────┘
                  │ 의존
┌─────────────────▼───────────────────────┐
│            Entity Layer                 │  ← DB 스키마 정의
│      (user.entity, refresh-token.entity)│
└─────────────────────────────────────────┘
```

### 레이어별 책임

| 레이어 | 책임 | 절대 하지 말아야 할 것 |
|---|---|---|
| **Controller** | HTTP 요청 파싱, 응답 반환, 데코레이터 적용 | DB 접근, 비즈니스 로직 |
| **Service** | 비즈니스 규칙, 트랜잭션 조율, 여러 Repository 조합 | 직접 SQL 쿼리 |
| **Repository** | DB 쿼리, ORM 사용, 트랜잭션 컨텍스트 인식 | 비즈니스 로직 |
| **Entity** | DB 컬럼 정의, 관계 설정 | 로직 포함 |

---

## 3. 디렉토리 구조 상세

```
src/
│
├── main.ts                          # Bootstrap: 미들웨어, 보안, Swagger 설정
├── app.module.ts                    # 루트 모듈: 전역 Provider 등록
│
├── config/                          # ── 설정 레이어 ──
│   ├── validation.schema.ts         # Joi 환경변수 검증 스키마 (앱 시작 시 실행)
│   ├── app.config.ts                # 앱 기본 설정 (포트, 환경, CORS)
│   ├── database.config.ts           # TypeORM 연결 설정
│   ├── jwt.config.ts                # JWT secret, expiry 설정
│   └── redis.config.ts              # Redis 연결 설정
│
├── database/                        # ── 데이터베이스 레이어 ──
│   ├── database.module.ts           # TypeORM forRootAsync 등록
│   ├── base.repository.ts           # 트랜잭션 인식 베이스 레포지토리
│   └── migrations/                  # TypeORM 마이그레이션 파일 (CLI 생성)
│       └── data-source.ts           # CLI 전용 DataSource
│
├── transaction/                     # ── 트랜잭션 레이어 (Global) ──
│   ├── transaction.module.ts        # @Global() 모듈
│   ├── transaction.context.ts       # AsyncLocalStorage<EntityManager>
│   ├── transaction.service.ts       # runInTransaction() + isolationLevel + 중첩 처리
│   ├── transaction.decorator.ts     # @Transactional({ isolationLevel? }) 메서드 데코레이터
│   ├── advisory-lock.service.ts     # PostgreSQL Advisory Lock (withLock/tryWithLock/withXactLock)
│   ├── advisory-lock.decorator.ts   # @WithAdvisoryLock(key) 메서드 데코레이터
│   └── lock-key.ts                  # 락 키 중앙 관리 (LockKey 상수/함수)
│
├── redis/                           # ── Redis 레이어 (Global) ──
│   ├── redis.module.ts              # ioredis 클라이언트 프로바이더
│   └── redis.service.ts             # Redis 래퍼 서비스
│
├── common/                          # ── 공통 레이어 ──
│   ├── decorators/
│   │   ├── public.decorator.ts      # @Public() - JWT Guard 우회
│   │   └── current-user.decorator.ts# @CurrentUser() - JwtPayload 주입
│   ├── filters/
│   │   └── global-exception.filter.ts # 전역 예외 → 표준 에러 응답
│   ├── guards/
│   │   └── jwt-auth.guard.ts        # 전역 JWT Guard (APP_GUARD)
│   ├── interceptors/
│   │   ├── response.interceptor.ts  # 성공 응답 래핑 (APP_INTERCEPTOR)
│   │   └── logging.interceptor.ts   # HTTP 로깅 (APP_INTERCEPTOR)
│   └── dto/
│       └── pagination.dto.ts        # 공통 페이지네이션 쿼리 DTO
│
├── auth/                            # ── 인증 모듈 ──
│   ├── auth.module.ts
│   ├── auth.controller.ts           # /auth 엔드포인트 5개
│   ├── auth.service.ts              # 인증 비즈니스 로직
│   ├── strategies/
│   │   ├── local.strategy.ts        # email/password → User
│   │   ├── jwt.strategy.ts          # Bearer Token → JwtPayload
│   │   └── jwt-refresh.strategy.ts  # Cookie → JwtRefreshPayload
│   ├── guards/
│   │   ├── local-auth.guard.ts      # LocalStrategy 실행
│   │   └── jwt-refresh.guard.ts     # JwtRefreshStrategy 실행
│   └── dto/
│       ├── register.dto.ts
│       ├── login.dto.ts
│       └── token-response.dto.ts
│
├── user/                            # ── 사용자 모듈 ──
│   ├── user.module.ts
│   ├── user.service.ts
│   ├── user.repository.ts           # BaseRepository<User> 확장
│   ├── refresh-token.repository.ts  # BaseRepository<RefreshToken> 확장
│   ├── entities/
│   │   ├── user.entity.ts           # users 테이블
│   │   └── refresh-token.entity.ts  # refresh_tokens 테이블
│   └── dto/
│       ├── create-user.dto.ts
│       └── update-user.dto.ts
│
├── health/                          # ── 헬스체크 모듈 ──
│   ├── health.module.ts
│   └── health.controller.ts         # GET /health
│
└── cron/                            # ── 크론잡 모듈 ──
    ├── cron.module.ts
    └── user-stats.cron.ts           # 5개 크론잡
```

---

## 4. 요청 처리 흐름

### 인증이 필요한 일반 요청

```
Client
  │
  │ GET /api/v1/auth/me
  │ Authorization: Bearer <accessToken>
  ▼
[Helmet 미들웨어] → 보안 헤더 추가
  │
[CORS 미들웨어] → Origin 검증
  │
[CookieParser 미들웨어] → req.cookies 파싱
  │
[JwtAuthGuard (전역)]
  │ @Public() 없음 → JWT 검증 진행
  │ passport-jwt → accessToken 디코딩
  │ JwtStrategy.validate() → JwtPayload 반환
  │ req.user = { sub, email }
  │
[ThrottlerGuard (전역)]
  │ Redis에서 현재 IP 요청 횟수 확인
  │ 제한 초과 → 429 Too Many Requests
  │
[LoggingInterceptor] → 요청 시작 시간 기록
  │
[ResponseInterceptor] → Observable 래핑
  │
[AuthController.getMe()]
  │ @CurrentUser() → req.user 주입
  │ return { sub, email }
  │
[ResponseInterceptor (응답)]
  │ { code: 200, message: "Success", error: null, data: { sub, email } }
  │
[LoggingInterceptor (응답)]
  │ GET /api/v1/auth/me → 200 (15ms)
  ▼
Client
```

### 예외 발생 시

```
Controller / Service / Repository
  │ throw new UnauthorizedException('...')
  │ throw new QueryFailedError(...)
  │ throw new Error(...)
  ▼
[GlobalExceptionFilter]
  │ HttpException → statusCode, message 추출
  │ QueryFailedError (code 23505) → 409 Conflict
  │ EntityNotFoundError → 404 Not Found
  │ 기타 → 500 Internal Server Error
  │ 500↑ → logger.error() / 400↑ → logger.warn()
  ▼
{
  "code": 401,
  "message": "인증이 필요합니다.",
  "error": "Unauthorized",
  "data": null
}
```

### @Public() 라우트 (회원가입/로그인)

```
Client
  │ POST /api/v1/auth/register
  ▼
[JwtAuthGuard]
  │ Reflector로 @Public() 메타데이터 확인
  │ isPublic === true → 즉시 통과 (JWT 검증 생략)
  ▼
[ThrottlerGuard]
  │ 컨트롤러에 @Throttle({ default: { limit: 10, ttl: 60000 } })
  │ 분당 10회 제한 적용
  ▼
[AuthController.register()]
  └→ AuthService.register()
       └→ [트랜잭션 시작] (@Transactional)
            ├→ UserRepository.findByEmail() → 중복 확인
            ├→ UserService.create() → 유저 생성
            └→ RefreshTokenRepository.save() → 토큰 저장
       [트랜잭션 커밋]
       └→ res.cookie('refresh_token', ..., { httpOnly: true })
       └→ return { accessToken, userId, email }
```

---

## 5. 트랜잭션 아키텍처

### 설계 원칙: AsyncLocalStorage 기반

Node.js의 `AsyncLocalStorage`를 활용하여 비동기 실행 체인 전체에 동일한 `EntityManager`를 전파합니다. 서비스나 레포지토리에 `EntityManager`를 파라미터로 넘기지 않아도 됩니다.

```
TransactionService.runInTransaction(fn, { isolationLevel? })
│
├─ [이미 트랜잭션 중?] ALS에 EntityManager 있음
│   └→ fn() 그대로 실행 (기존 트랜잭션 재사용, isolationLevel 무시)
│
└─ [새 트랜잭션 시작]
    DataSource.transaction(isolationLevel ?? 'READ COMMITTED', manager => {
      AsyncLocalStorage.run(manager, () => {
        fn()  ← 이 실행 체인 내 모든 코드에서
               │ TransactionContext.getManager()로
               └→ 동일한 manager 접근 가능
      })
    })
```

### 구성 요소

```
transaction.context.ts          transaction.service.ts
┌──────────────────────┐        ┌──────────────────────────────────┐
│  TransactionContext  │        │   TransactionService             │
│                      │        │                                  │
│  storage:            │◄───────│  runInTransaction(fn, options) { │
│  AsyncLocalStorage   │        │    existingMgr = ctx             │
│  <EntityManager>     │        │      .getManager()               │
│                      │        │    if (existingMgr)              │
│  run(mgr, fn)        │        │      return fn()  // 재사용      │
│  getManager()        │        │    else                          │
└──────────────────────┘        │      dataSource.transaction(     │
                                │        options?.isolationLevel,  │
                                │        mgr => ctx.run(mgr, fn))  │
                                └──────────────────────────────────┘

base.repository.ts
┌──────────────────────────────────────────────┐
│  BaseRepository<T>                           │
│                                              │
│  get repo(): Repository<T> {                 │
│    const mgr = txContext.getManager()        │
│      ?? dataSource.manager           ← 자동 │
│    return mgr.getRepository(entity)  ← 감지 │
│  }                                           │
└──────────────────────────────────────────────┘
```

### 사용 방법

```typescript
// ── 방법 1: @Transactional() 데코레이터 ──
// 필수 조건: 클래스에 `public readonly transactionService` 필드 존재
@Injectable()
export class OrderService {
  public readonly transactionService: TransactionService;

  constructor(
    private readonly orderRepo: OrderRepository,
    private readonly inventoryRepo: InventoryRepository,
    transactionService: TransactionService,
  ) {
    this.transactionService = transactionService;
  }

  @Transactional()
  async createOrder(dto: CreateOrderDto): Promise<Order> {
    const order = await this.orderRepo.save(dto);
    await this.inventoryRepo.decreaseStock(dto.productId, dto.quantity);
    return order;
  }

  // 격리 수준 지정
  @Transactional({ isolationLevel: 'REPEATABLE READ' })
  async settle(): Promise<void> { ... }
}

// ── 방법 2: runInTransaction() 수동 호출 ──
async complexOperation(): Promise<void> {
  await this.transactionService.runInTransaction(async () => {
    await this.repoA.save(...);
    await this.repoB.save(...);
  }, { isolationLevel: 'SERIALIZABLE' });
}

// ── 중첩 트랜잭션 (자동 처리) ──
@Transactional()
async outerMethod() {
  await this.transactionService.runInTransaction(async () => {
    // 이미 트랜잭션 컨텍스트가 존재 → 새 트랜잭션 없이 기존 것 사용
  });
}
```

---

## 5-1. Advisory Lock 아키텍처

### 설계 원칙

PostgreSQL의 Advisory Lock은 애플리케이션이 정의한 임의의 정수 키에 대해 락을 획득합니다. 트랜잭션이나 커넥션 풀과 독립적으로 동작하므로, 분산 환경에서 동일 자원에 대한 동시 접근을 방지하는 데 사용합니다.

```
AdvisoryLockService.withLock(key, fn)
│
│  key: string → SHA-256 앞 8바이트 → int64
│  key: bigint → 그대로 사용
│
├─ QueryRunner.connect()          ← 커넥션 고정 (세션 락은 같은 연결 필요)
│
├─ pg_advisory_lock($1)           ← 블로킹 획득
│
├─ fn()                           ← 임계 영역 실행
│
├─ pg_advisory_unlock($1)         ← 반드시 해제 (finally)
│
└─ QueryRunner.release()          ← 커넥션 반환
```

### 락 종류

| 메서드 | PostgreSQL 함수 | 동작 | 해제 |
|---|---|---|---|
| `withLock(key, fn)` | `pg_advisory_lock` | 블로킹 (획득까지 대기) | `finally`에서 명시적 해제 |
| `tryWithLock(key, fn)` | `pg_try_advisory_lock` | 논블로킹 (실패 시 `AdvisoryLockBusyException`) | `finally`에서 명시적 해제 |
| `withXactLock(key, fn)` | `pg_advisory_xact_lock` | 블로킹, 트랜잭션 내부 전용 | 트랜잭션 종료 시 자동 해제 |

### 락 키 관리

`src/transaction/lock-key.ts`의 `LockKey` 객체로 프로젝트 전체 락 키를 중앙 관리합니다.

```
LockKey.USER.REGISTER           → 'lock:user:register'
LockKey.USER.UPDATE(userId)     → 'lock:user:update:<userId>'
LockKey.ORDER.CREATE            → 'lock:order:create'
LockKey.ORDER.SETTLE(orderId)   → 'lock:order:settle:<orderId>'
LockKey.for('domain', id)       → 'lock:domain:<id>'
```

새 도메인을 추가할 때 `lock-key.ts`에 상수/함수를 추가합니다.

### @WithAdvisoryLock() + @Transactional() 조합 순서

```
요청 진입
│
@WithAdvisoryLock(key)  ── 먼저 Advisory Lock 획득
│
@Transactional()        ── 그 다음 트랜잭션 시작
│
메서드 실행
│
트랜잭션 커밋/롤백
│
Advisory Lock 해제
```

데코레이터는 아래에서 위로 적용되므로, `@WithAdvisoryLock`을 `@Transactional` **위에** 선언하면 "락 획득 → 트랜잭션 시작 → 실행 → 트랜잭션 종료 → 락 해제" 순서가 보장됩니다.

---

## 6. 인증 아키텍처

### 전체 인증 흐름

```
┌──────────────────────────────────────────────────────────────┐
│                     인증 전략 (Passport)                      │
│                                                              │
│  local.strategy.ts          jwt.strategy.ts                  │
│  ┌─────────────────────┐    ┌──────────────────────────────┐ │
│  │ LocalStrategy       │    │ JwtStrategy ('jwt')          │ │
│  │                     │    │                              │ │
│  │ username: 'email'   │    │ from: Bearer Token           │ │
│  │ validate(email, pw) │    │ secret: JWT_ACCESS_SECRET    │ │
│  │  → bcrypt.compare   │    │ validate(payload)            │ │
│  │  → return User      │    │  → return JwtPayload         │ │
│  └─────────────────────┘    └──────────────────────────────┘ │
│                                                              │
│  jwt-refresh.strategy.ts                                     │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ JwtRefreshStrategy ('jwt-refresh')                   │   │
│  │                                                      │   │
│  │ from: Cookie['refresh_token'] (HttpOnly)             │   │
│  │ secret: JWT_REFRESH_SECRET                           │   │
│  │ passReqToCallback: true                              │   │
│  │ validate(req, payload) → { ...payload, refreshToken }│   │
│  └──────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────┘
```

### 토큰 생명주기

```
[회원가입/로그인]
      │
      ▼
  AuthService.issueTokens(user, res)
      │
      ├── jwtService.sign(payload, { secret: ACCESS_SECRET, expiresIn: '15m' })
      │     └→ accessToken   ──────────────────────────┐
      │                                                 │ Response Body
      ├── jwtService.sign(payload, { secret: REFRESH_SECRET, expiresIn: '7d' })
      │     └→ rawRefreshToken                          │
      │           │                                     │
      │     bcrypt.hash(rawRefreshToken, 10)            │
      │           └→ hashedRefreshToken                 │
      │                 │                               │
      │           DB 저장 (refresh_tokens)              │
      │                                                 │
      └── res.cookie('refresh_token', rawRefreshToken, {│
              httpOnly: true, secure: true (prod)       │ Cookie
              sameSite: 'lax', maxAge: 7days            │
          })                                            │
                                                        ▼
                                                    Client 보관

[토큰 갱신]
      │ Cookie: refresh_token=<rawToken>
      │ (자동으로 브라우저가 전송)
      ▼
  JwtRefreshStrategy.validate()
      │ JWT 서명 검증 (REFRESH_SECRET)
      │ payload.sub = userId
      ▼
  AuthService.refresh(userId, rawToken, res)
      │
      ├── DB에서 hashedToken 조회
      ├── bcrypt.compare(rawToken, hashedToken) → 검증
      ├── 기존 토큰 DB에서 삭제 (Rotation)
      └── issueTokens() → 새 토큰 발급

[로그아웃]
      │
      ├── DB에서 userId의 모든 refresh_tokens 삭제
      └── res.clearCookie('refresh_token')
```

### 전역 Guard 설계

```
APP_GUARD 순서: [JwtAuthGuard, ThrottlerGuard]
                     │
    ┌────────────────┴────────────────────┐
    │         JwtAuthGuard                │
    │                                     │
    │  Reflector로 IS_PUBLIC_KEY 확인     │
    │                                     │
    │  @Public() 있음? ──Yes──► 통과      │
    │       │                             │
    │      No                             │
    │       │                             │
    │  AuthGuard('jwt').canActivate()     │
    │       │                             │
    │  JWT 유효? ──Yes──► req.user 설정  │
    │       │                             │
    │      No                             │
    │       │                             │
    │  handleRequest() → 401 UnauthorizedException
    └─────────────────────────────────────┘
```

---

## 7. 보안 레이어

### 보안 미들웨어 적용 순서 (main.ts)

```
요청 진입
    │
    ▼
1. Helmet (HTTP 보안 헤더)
   ├── X-Content-Type-Options: nosniff
   ├── X-Frame-Options: DENY (Clickjacking 방지)
   ├── X-XSS-Protection (XSS 필터)
   ├── Strict-Transport-Security (HSTS, 프로덕션)
   └── Content-Security-Policy (프로덕션)
    │
    ▼
2. CORS
   ├── Origin 화이트리스트 검증 (CORS_ORIGINS env)
   ├── credentials: true (Cookie 허용)
   ├── maxAge: 86400 (24시간 preflight 캐시)
   └── 허용 메서드: GET, POST, PUT, PATCH, DELETE, OPTIONS
    │
    ▼
3. CookieParser
   └── Cookie 서명 검증 (COOKIE_SECRET)
    │
    ▼
4. ValidationPipe (전역)
   ├── whitelist: true (DTO에 없는 속성 제거)
   ├── forbidNonWhitelisted: true (알 수 없는 속성 → 400)
   └── transform: true (타입 자동 변환)
    │
    ▼
5. ThrottlerGuard (전역)
   ├── 기본: 분당 100 요청
   ├── /auth/login: 분당 5 요청 (오버라이드)
   ├── /auth/register: 분당 10 요청 (오버라이드)
   └── /health: SkipThrottle
    │
    ▼
6. JwtAuthGuard (전역)
   └── @Public() 없으면 모든 라우트에 JWT 검증
```

### Rate Limiting 정책

| 엔드포인트 | TTL | Limit | 이유 |
|---|---|---|---|
| 전역 (기본) | 1분 | 100회 | 일반 API 남용 방지 |
| POST /auth/login | 1분 | 5회 | Brute Force 방지 |
| POST /auth/register | 1분 | 10회 | 스팸 가입 방지 |
| GET /health | - | 무제한 | 헬스체크 도구 허용 |

---

## 8. 로깅 아키텍처

### nestjs-pino 구조

```
HTTP 요청
    │
    ▼
[pino-http 미들웨어]
├── 자동 요청 ID 생성 (req.id)
├── 요청 시작 로그 (DEBUG)
└── 응답 완료 로그 (INFO: method, url, statusCode, responseTime)
    │
    ▼
[서비스/레포지토리 코드]
    │ Logger.log() / Logger.error() / Logger.warn()
    ▼
[Pino Logger]
    │
    ├─ [개발 환경] pino-pretty 트랜스포트
    │    2026-05-27 12:00:00 [INFO] GET /api/v1/auth/me → 200 (15ms)
    │
    └─ [프로덕션] JSON 형식 stdout
         {
           "level": 30,
           "time": "2026-05-27T12:00:00.000Z",
           "req": { "method": "GET", "url": "/api/v1/auth/me", "id": "uuid" },
           "res": { "statusCode": 200 },
           "responseTime": 15,
           "msg": "request completed"
         }
```

### 로그 레벨 정책

| 레벨 | 환경 | 사용처 |
|---|---|---|
| `debug` | 개발 | 상세 쿼리, 변수 값 |
| `info` | 개발/프로덕션 | 정상 요청 처리, 크론잡 완료 |
| `warn` | 개발/프로덕션 | 4xx 에러, 재시도 가능 오류 |
| `error` | 개발/프로덕션 | 5xx 에러, 예외 스택 트레이스 |

### 민감 정보 마스킹 (redact)

```typescript
redact: {
  paths: ['req.headers.authorization', 'req.headers.cookie'],
  remove: true,  // 로그에서 완전 제거
}
```

---

## 9. 모듈 의존성 그래프

```
AppModule
│
├── ConfigModule (isGlobal: true)
│     └── validationSchema (Joi)
│
├── LoggerModule (nestjs-pino)
│     └── depends on: ConfigModule
│
├── ThrottlerModule
│     └── depends on: ConfigModule
│
├── ScheduleModule (크론잡 활성화)
│
├── DatabaseModule (@Global 아님)
│     └── TypeORM → PostgreSQL
│
├── TransactionModule (@Global: true)
│     ├── TransactionContext
│     ├── TransactionService → depends on: DataSource, TransactionContext
│     └── AdvisoryLockService → depends on: DataSource, TransactionContext
│
├── RedisModule (@Global: true)
│     ├── REDIS_CLIENT (ioredis)
│     └── RedisService
│
├── AuthModule
│     ├── depends on: UserModule
│     ├── depends on: JwtModule
│     ├── depends on: PassportModule
│     ├── LocalStrategy → AuthService
│     ├── JwtStrategy → ConfigService
│     ├── JwtRefreshStrategy → ConfigService
│     └── AuthService → UserService, UserRepository, RefreshTokenRepository,
│                        JwtService, ConfigService, TransactionService
│
├── UserModule (exports: UserService, UserRepository, RefreshTokenRepository)
│     ├── UserService → UserRepository, TransactionService
│     ├── UserRepository → BaseRepository (DataSource, TransactionContext)
│     └── RefreshTokenRepository → BaseRepository
│
├── HealthModule
│     └── HealthController → TerminusModule, RedisService
│
└── CronModule
      └── UserStatsCron → UserService, RefreshTokenRepository
```

---

## 10. 데이터베이스 스키마

### ERD

```
┌─────────────────────────────┐         ┌──────────────────────────────┐
│          users              │         │       refresh_tokens          │
├─────────────────────────────┤         ├──────────────────────────────┤
│ id          UUID  PK        │ 1     * │ id          UUID  PK         │
│ email       VARCHAR(255) UQ │◄────────│ userId      UUID  FK         │
│ password    VARCHAR(255)    │         │ token       VARCHAR(512)      │
│             (select:false)  │         │             (bcrypt hash)     │
│ name        VARCHAR(100)    │         │ expiresAt   TIMESTAMP        │
│ status      ENUM            │         │ createdAt   TIMESTAMP        │
│             (active/dormant │         │                              │
│              /withdrawn)    │         │ ON DELETE CASCADE            │
│ lastLoginAt TIMESTAMP NULL  │         └──────────────────────────────┘
│ createdAt   TIMESTAMP       │
│ updatedAt   TIMESTAMP       │
└─────────────────────────────┘
```

### 설계 결정 사항

| 결정 | 이유 |
|---|---|
| `id: UUID` 사용 | 순차 int ID는 총 사용자 수 노출, IDOR 공격 취약 |
| `password: select: false` | 기본 쿼리에서 비밀번호 필드 제외 → 실수 방지 |
| Refresh Token bcrypt 해시 저장 | DB 탈취 시에도 원본 토큰 노출 방지 |
| ON DELETE CASCADE | 유저 삭제 시 토큰 자동 정리 |
| `status` ENUM | 휴면/탈퇴 처리를 소프트 방식으로 관리 |
| `lastLoginAt` NULL 허용 | 한 번도 로그인 안 한 사용자 구분 가능 |

---

## 11. 크론잡 설계

```
┌─────────────────────────────────────────────────────────────────┐
│                     UserStatsCron                               │
│                                                                 │
│  매일 01:00  ──► dailyStats()                                   │
│                   └─ userRepo.countNewUsers(어제 00:00, 어제 23:59) │
│                   └─ logger.log("일별 신규 가입자: N명")        │
│                                                                 │
│  매주 월 02:00 ──► weeklyStats()                                │
│                   └─ userRepo.countNewUsers(7일 전, 지금)       │
│                   └─ logger.log("주별 신규 가입자: N명")        │
│                                                                 │
│  매월 1일 03:00 ──► monthlyStats()                              │
│                   └─ userRepo.countNewUsers(지난달 1일, 지난달 말일) │
│                   └─ logger.log("월별 신규 가입자: N명")        │
└─────────────────────────────────────────────────────────────────┘
```

### 크론잡 확장 방법

```typescript
// cron/user-stats.cron.ts에 메서드 추가
@Cron('0 4 * * *', { name: 'my-new-job' })
async handleMyNewJob(): Promise<void> {
  this.logger.log('[CronJob] 새 잡 시작');
  try {
    // 로직
  } catch (error) {
    this.logger.error('[CronJob] 실패', (error as Error).stack);
  }
}
```

---

## 12. 환경별 설정 전략

```
┌────────────────┬─────────────────────────────────┬──────────────────────┐
│     설정 항목  │          개발 (development)      │   프로덕션 (production)│
├────────────────┼─────────────────────────────────┼──────────────────────┤
│ DB_SYNCHRONIZE │ true (엔티티 변경 자동 반영)     │ false (마이그레이션만)│
│ DB_LOGGING     │ true (SQL 쿼리 출력)             │ false                │
│ LOG_LEVEL      │ debug                           │ info                 │
│ Pino Transport │ pino-pretty (컬러 출력)          │ JSON stdout          │
│ CSP (Helmet)   │ false (Swagger UI 허용)          │ strict               │
│ HSTS           │ false                           │ maxAge: 1년          │
│ Swagger UI     │ /api-docs 활성화                 │ 비활성화             │
│ Cookie.secure  │ false (HTTP 허용)               │ true (HTTPS만)       │
│ THROTTLE_LIMIT │ 1000 (개발 편의)                │ 100                  │
└────────────────┴─────────────────────────────────┴──────────────────────┘
```

### 환경변수 로드 순서

```
1. .env.{NODE_ENV}  (예: .env.development, .env.production)
2. .env             (공통 fallback)
↓
Joi 스키마로 타입/필수 여부 검증 (앱 시작 시)
↓
registerAs() 팩토리로 네임스페이스 분리
  app.*         database.*       jwt.*        redis.*
↓
ConfigService.get('app.port') 형태로 접근
```

---

## 13. 새 기능 모듈 추가 가이드

새로운 도메인(예: `Post`)을 추가할 때 따라야 할 순서입니다.

### Step 1: 엔티티 생성

```typescript
// src/post/entities/post.entity.ts
@Entity('posts')
export class Post {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() title: string;
  @Column('text') content: string;
  @Column() authorId: string;
  @ManyToOne(() => User) author: User;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
```

### Step 2: 레포지토리 생성 (BaseRepository 상속)

```typescript
// src/post/post.repository.ts
@Injectable()
export class PostRepository extends BaseRepository<Post> {
  constructor(dataSource: DataSource, txContext: TransactionContext) {
    super(Post, dataSource, txContext);
  }

  async findByAuthorId(authorId: string): Promise<Post[]> {
    return this.repo.find({ where: { authorId } });
  }
}
```

### Step 3: 서비스 생성 (@Transactional 패턴 적용)

```typescript
// src/post/post.service.ts
@Injectable()
export class PostService {
  public readonly transactionService: TransactionService; // 필수!

  constructor(
    private readonly postRepository: PostRepository,
    transactionService: TransactionService,
  ) {
    this.transactionService = transactionService;
  }

  @Transactional()
  async create(dto: CreatePostDto, authorId: string): Promise<Post> {
    return this.postRepository.save({ ...dto, authorId });
  }
}
```

### Step 4: 컨트롤러 생성

```typescript
// src/post/post.controller.ts
@ApiTags('Posts')
@ApiBearerAuth()
@Controller('posts')
export class PostController {
  constructor(private readonly postService: PostService) {}

  @Post()
  create(@Body() dto: CreatePostDto, @CurrentUser() user: JwtPayload) {
    return this.postService.create(dto, user.sub);
  }
}
```

### Step 5: 모듈 등록

```typescript
// src/post/post.module.ts
@Module({
  imports: [TypeOrmModule.forFeature([Post])],
  controllers: [PostController],
  providers: [PostService, PostRepository],
  exports: [PostService],
})
export class PostModule {}
```

### Step 6: AppModule에 추가

```typescript
// src/app.module.ts
import { PostModule } from './post/post.module';

@Module({
  imports: [
    // ... 기존 모듈들
    PostModule, // 추가
  ],
})
export class AppModule {}
```

### Step 7: 마이그레이션 생성

```bash
make migration-gen name=CreatePostsTable
make migration-run
```

---

## 14. 기술 선택 근거

### TypeORM vs Prisma

| 기준 | TypeORM (선택) | Prisma |
|---|---|---|
| 트랜잭션 유연성 | EntityManager 직접 제어 가능 | 제한적 |
| AsyncLocalStorage 통합 | 자연스럽게 가능 | 추가 설정 필요 |
| NestJS 통합 | 공식 `@nestjs/typeorm` | 서드파티 |
| 마이그레이션 | CLI 기반 | Prisma Migrate |
| 타입 안전성 | 보통 | 매우 강함 |

> 결론: 유연한 트랜잭션 제어가 필요한 복잡한 비즈니스 로직에 TypeORM이 더 적합.

### nestjs-pino vs Winston

| 기준 | nestjs-pino (선택) | Winston |
|---|---|---|
| 성능 | 매우 빠름 (비동기) | 보통 |
| NestJS 통합 | LoggerModule.forRoot() | 수동 설정 |
| 구조화 로깅 | JSON 자동 | 수동 설정 |
| HTTP 로그 | pinoHttp 내장 | 별도 미들웨어 |
| 요청 ID 추적 | 자동 | 수동 구현 |

> 결론: 성능과 구조화 로깅 자동화 면에서 nestjs-pino가 우위.

### HttpOnly Cookie vs Response Body (Refresh Token)

| 기준 | HttpOnly Cookie (선택) | Response Body |
|---|---|---|
| XSS 취약성 | JS로 접근 불가 (안전) | localStorage → XSS 취약 |
| CSRF 취약성 | SameSite: lax로 방어 | 해당 없음 |
| 모바일 앱 | 쿠키 관리 필요 | 더 단순 |
| 서버간 통신 | 복잡 | 단순 |

> 결론: 웹 보안을 최우선으로, HttpOnly Cookie 선택. 모바일/서버간 통신이 필요하다면 Response Body 방식도 옵션으로 지원 가능.

### UUID vs Auto Increment ID

| 기준 | UUID (선택) | Auto Increment |
|---|---|---|
| 보안 | 예측 불가 | 순차 → IDOR 공격 취약 |
| 분산 시스템 | 전역 유일 | 서버별 충돌 가능 |
| 성능 | 인덱스 다소 느림 | 빠름 |
| 사용자 수 노출 | 없음 | URL에서 추정 가능 |

> 결론: 보안과 확장성을 위해 UUID 선택.

### HTTP 요청 진입

HTTP 요청 진입                                                                                                    
      │                                                                                                             
      ▼                                                                                                             
  ① Middleware                                                                                                      
      ├─ LoggerModule (nestjs-pino)          app.module.ts:40-93                                                    
      ├─ cookieParser                         main.ts:22                                                            
      ├─ helmet (보안 헤더)                   main.ts:35-54                                                         
      └─ CORS                                 main.ts:57-73                                                         
      │                                                                                                             
      ▼                                                                                                           
  ② Guard                                                                                                           
      ├─ JwtAuthGuard  (@Public() 체크 → JWT 검증)   app.module.ts:127                                            
      └─ ThrottlerGuard (Rate Limiting)              app.module.ts:132                                              
      │
      ▼                                                                                                             
  ③ Pipe                                                                                                          
      └─ ValidationPipe (DTO 검증 + 타입 변환)       main.ts:76                                                     
      │ 
      ▼                                                                                                             
  ④ Interceptor (진입)                                                                                            
      ├─ LoggingInterceptor  ← 요청 시간 기록 시작   app.module.ts:147                                              
      └─ ResponseInterceptor ← 응답 대기              app.module.ts:142                                             
      │                                                                                                             
      ▼                                                                                                             
  ⑤ Controller → Service → Repository                                                                               
      │                                                                                                           
      ▼
  ④ Interceptor (복귀)
      ├─ ResponseInterceptor ← { code, message, error, data } 래핑
      └─ LoggingInterceptor  ← 응답 시간 측정 + 로그                                                                
      │                                                                                                             
      ▼                                                                                                             
  ⑥ ExceptionFilter (예외 발생 시에만)                                                                              
      └─ GlobalExceptionFilter                       app.module.ts:137                                            
           ├─ HttpException → 4xx                                                                                   
           ├─ EntityNotFoundError → 404
           ├─ QueryFailedError → 400/409                                                                            
           └─ Generic Error → 500                                                                                 
      │                                                                                                             
      ▼                                                                                                           
  HTTP 응답
                                                                                                                    
  주요 파일 위치:
                                                                                                                    
  ┌─────────────────────────┬─────────────────────────────────────────────────┐                                     
  │         레이어          │                      파일                       │
  ├─────────────────────────┼─────────────────────────────────────────────────┤                                     
  │ Guard                   │ src/common/guards/jwt-auth.guard.ts             │                                   
  ├─────────────────────────┼─────────────────────────────────────────────────┤
  │ Interceptor (응답 래핑) │ src/common/interceptors/response.interceptor.ts │
  ├─────────────────────────┼─────────────────────────────────────────────────┤                                     
  │ Interceptor (로깅)      │ src/common/interceptors/logging.interceptor.ts  │
  ├─────────────────────────┼─────────────────────────────────────────────────┤                                     
  │ ExceptionFilter         │ src/common/filters/global-exception.filter.ts   │                                   
  ├─────────────────────────┼─────────────────────────────────────────────────┤                                     
  │ 전역 등록               │ src/app.module.ts:127-150                       │
  └─────────────────────────┴─────────────────────────────────────────────────┘                                     
                                                                                                                  
  한 가지 주의할 점: Interceptor는 등록 순서대로 양방향으로 감싸는 구조라, LoggingInterceptor가 바깥 레이어,        
  ResponseInterceptor가 안쪽 레이어입니다. 즉 로깅이 응답 래핑보다 먼저 시작되고 나중에 끝납니다.