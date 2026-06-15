# NestJS Production-Ready Backend Template

NestJS v11 기반의 프로덕션 레디 백엔드 템플릿입니다.

## 🚀 기술 스택

| 범주 | 기술 |
|---|---|
| 프레임워크 | NestJS v11 + TypeScript 5.x |
| 런타임 | Node.js v24 LTS |
| 데이터베이스 | PostgreSQL + TypeORM |
| 인증 | JWT (Access Token + Refresh Token) |
| 캐시 / Rate Limiting | Redis + @nestjs/throttler |
| 로깅 | nestjs-pino (구조화된 JSON 로깅) |
| 보안 | Helmet + CORS |
| API 문서 | Swagger / OpenAPI |
| 모니터링 | @nestjs/terminus (헬스체크) |
| 스케줄러 | @nestjs/schedule (크론잡) |
| 컨테이너 | Docker + docker-compose |

## 📁 프로젝트 구조

```
src/
├── config/              # 환경변수 설정 팩토리 + Joi 검증 스키마
├── database/            # TypeORM 모듈 + 베이스 레포지토리 + 마이그레이션
├── transaction/         # AsyncLocalStorage 기반 트랜잭션 시스템
├── redis/               # ioredis 전역 모듈
├── common/              # 공통 필터, 인터셉터, 가드, 데코레이터
├── auth/                # JWT 인증 (로그인, 회원가입, 토큰 갱신)
├── user/                # 사용자 모듈 (엔티티, 레포지토리, 서비스)
├── health/              # 헬스체크 엔드포인트
└── cron/                # 크론잡 (일별/주별/월별 신규 가입자 집계)
```

## ⚡ 빠른 시작

### 1. 환경변수 설정

```bash
cp .env.example .env.development
# .env.development 파일을 수정하여 DB, Redis, JWT 설정을 입력하세요
```

### 2. 인프라 실행 (DB + Redis)

```bash
make docker-infra
```

### 3. 개발 서버 시작

```bash
make install
make dev
```

서버가 시작되면:
- **API**: http://localhost:3000/api/v1
- **Swagger UI**: http://localhost:3000/api-docs
- **Health Check**: http://localhost:3000/health

## 🔧 주요 기능

### 트랜잭션 처리

AsyncLocalStorage 기반으로 서비스 레이어에서 명시적으로 EntityManager를 전달하지 않고도 트랜잭션을 사용합니다. 격리 수준(Isolation Level)도 지원합니다.

```typescript
// 방법 1: @Transactional() 데코레이터 (자동)
@Transactional()
async createUserWithProfile(dto: CreateUserDto) {
  const user = await this.userRepository.save(dto);
  await this.profileRepository.save({ userId: user.id });
  return user;
}

// 격리 수준 지정
@Transactional({ isolationLevel: 'REPEATABLE READ' })
async settle() { ... }

// 방법 2: runInTransaction() 수동 호출
async complexOperation() {
  return this.transactionService.runInTransaction(async () => {
    // 여러 레포지토리 작업이 같은 트랜잭션 내에서 실행됨
  }, { isolationLevel: 'SERIALIZABLE' });
}
```

### Advisory Lock (분산 락)

PostgreSQL Advisory Lock 기반 분산 락으로 동시 접근을 제어합니다. 락 키는 `LockKey`로 중앙 관리합니다.

```typescript
// 세션 수준 락 (블로킹) — 데코레이터
@WithAdvisoryLock(LockKey.ORDER.SETTLE(orderId))
@Transactional({ isolationLevel: 'REPEATABLE READ' })
async settleOrder(orderId: string) { ... }

// 세션 수준 락 — 수동 호출
await this.advisoryLockService.withLock(LockKey.for('payment', id), async () => { ... });

// 논블로킹 (획득 불가 시 AdvisoryLockBusyException)
await this.advisoryLockService.tryWithLock(LockKey.USER.REGISTER, async () => { ... });

// 트랜잭션 수준 락 (트랜잭션 종료 시 자동 해제)
@Transactional()
async process() {
  await this.advisoryLockService.withXactLock(LockKey.for('job', jobId), async () => { ... });
}
```

### JWT 인증

- **Access Token**: 15분 유효, Authorization 헤더로 전달
- **Refresh Token**: 7일 유효, HttpOnly Cookie로 전달
- **토큰 로테이션**: Refresh 시 기존 토큰 무효화 후 새 토큰 발급

```typescript
@Public()       // 인증 불필요
@Post('login')
async login() { ... }

@Get('profile') // 인증 필요 (전역 적용)
async getProfile(@CurrentUser() user: JwtPayload) { ... }
```

### Rate Limiting

```typescript
@Throttle({ default: { ttl: 60000, limit: 5 } }) // 분당 5회 (엄격)
@Post('login')

@SkipThrottle()  // Rate Limiting 제외
@Get('health')
```

### 응답 형식

모든 응답(성공/에러)은 통일된 구조를 따릅니다.

**성공 (200)**: 
```json
{
  "code": 200,
  "message": "Success",
  "error": null,
  "data": { ... }
}
```

**에러 (400/401/500 등)**:
```json
{
  "code": 400,
  "message": "유효성 검사 실패",
  "error": "Bad Request",
  "data": null
}
```

## 🔑 Auth API

| Method | Endpoint | 설명 | 인증 |
|---|---|---|---|
| POST | /api/v1/auth/register | 회원가입 | ❌ |
| POST | /api/v1/auth/login | 로그인 | ❌ |
| POST | /api/v1/auth/refresh | 토큰 갱신 (Cookie) | ❌ |
| POST | /api/v1/auth/logout | 로그아웃 | ✅ |
| GET | /api/v1/auth/me | 내 정보 조회 | ✅ |

## 🕐 크론잡

| 잡 이름 | 스케줄 | 설명 |
|---|---|---|
| daily-stats | 매일 01:00 | 전날 신규 가입자 수 집계 |
| weekly-stats | 매주 월 02:00 | 최근 7일 신규 가입자 수 집계 |
| monthly-stats | 매월 1일 03:00 | 전월 신규 가입자 수 집계 |

## 🛠 Makefile 명령어

```bash
make help           # 도움말
make install        # npm install
make dev            # 개발 서버
make build          # 프로덕션 빌드
make test           # 단위 테스트
make test-cov       # 커버리지 테스트
make lint           # ESLint
make docker-infra   # DB + Redis만 실행 (개발용)
make docker-up      # 전체 스택 실행
make docker-down    # 컨테이너 종료
make migration-gen name=CreateUsersTable
make migration-run  # 마이그레이션 실행
make migration-rev  # 마이그레이션 롤백
```

## 🔒 보안 설정

- **Helmet**: XSS, Clickjacking, HSTS 등 HTTP 보안 헤더
- **CORS**: 화이트리스트 기반 Origin 관리
- **Rate Limiting**: Redis 기반 분산 Rate Limiting
- **Refresh Token**: bcrypt 해시 저장, HttpOnly Cookie 전달
- **ValidationPipe**: DTO 기반 입력 검증, unknown 프로퍼티 자동 제거

## 📦 환경변수

`.env.example` 파일을 참고하여 `.env.development` (개발) 또는 `.env.production` (프로덕션)을 설정하세요.

> ⚠️ **주의**: 프로덕션에서는 `DB_SYNCHRONIZE=false`로 설정하고 반드시 마이그레이션을 사용하세요.
