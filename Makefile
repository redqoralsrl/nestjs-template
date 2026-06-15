.PHONY: help install dev build start test test-cov lint format \
        docker-up docker-infra docker-down docker-logs \
        migration-gen migration-run migration-rev migration-show \
        clean

# ─── 기본 도움말 ───
help:
	@echo ""
	@echo "┌─────────────────────────────────────────────────┐"
	@echo "│         NestJS Template - Makefile Commands       │"
	@echo "└─────────────────────────────────────────────────┘"
	@echo ""
	@echo "  개발:"
	@echo "    make install          의존성 설치"
	@echo "    make dev              개발 서버 실행 (watch mode)"
	@echo "    make build            프로덕션 빌드"
	@echo "    make start            프로덕션 서버 실행"
	@echo ""
	@echo "  테스트:"
	@echo "    make test             단위 테스트 실행"
	@echo "    make test-cov         커버리지 포함 테스트"
	@echo "    make test-e2e         E2E 테스트 실행"
	@echo ""
	@echo "  코드 품질:"
	@echo "    make lint             ESLint 검사 및 수정"
	@echo "    make format           Prettier 포맷팅"
	@echo ""
	@echo "  Docker:"
	@echo "    make docker-infra     DB + Redis 컨테이너만 실행 (개발용)"
	@echo "    make docker-up        전체 스택 실행"
	@echo "    make docker-down      컨테이너 종료"
	@echo "    make docker-logs      앱 로그 확인"
	@echo ""
	@echo "  마이그레이션:"
	@echo "    make migration-gen name=MigrationName   마이그레이션 생성"
	@echo "    make migration-run    마이그레이션 실행"
	@echo "    make migration-rev    마이그레이션 롤백"
	@echo "    make migration-show   마이그레이션 목록 확인"
	@echo ""

# ─── 개발 ───
install:
	npm install

dev:
	npm run start:dev

build:
	npm run build

start:
	NODE_ENV=production npm run start:prod

# ─── 테스트 ───
test:
	npm run test

test-watch:
	npm run test:watch

test-cov:
	npm run test:cov

test-e2e:
	npm run test:e2e

# ─── 코드 품질 ───
lint:
	npm run lint

format:
	npm run format

# ─── Docker ───
docker-infra:
	docker-compose up -d postgres redis
	@echo "✅ PostgreSQL + Redis 컨테이너 실행 완료"
	@echo "   PostgreSQL: localhost:5432"
	@echo "   Redis:      localhost:6379"

docker-up:
	docker-compose --profile production up -d
	@echo "✅ 전체 스택 실행 완료"

docker-down:
	docker-compose down

docker-logs:
	docker-compose logs -f app

docker-clean:
	docker-compose down -v --remove-orphans

# ─── 마이그레이션 ───
migration-gen:
ifndef name
	$(error name 파라미터가 필요합니다. 예: make migration-gen name=CreateUsersTable)
endif
	npm run typeorm -- migration:generate src/database/migrations/$(name) -d src/database/data-source.ts

migration-run:
	npm run typeorm -- migration:run -d src/database/data-source.ts

migration-rev:
	npm run typeorm -- migration:revert -d src/database/data-source.ts

migration-show:
	npm run typeorm -- migration:show -d src/database/data-source.ts

# ─── 기타 ───
clean:
	rm -rf dist node_modules
