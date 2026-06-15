import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { EntityManager } from 'typeorm';

/**
 * AsyncLocalStorage 기반 트랜잭션 컨텍스트.
 * 비동기 실행 체인 안에서 동일한 EntityManager를 공유합니다.
 */
@Injectable()
export class TransactionContext {
  private readonly storage = new AsyncLocalStorage<EntityManager>();

  /**
   * 주어진 EntityManager로 fn을 실행합니다.
   * fn 실행 중 getManager()를 호출하면 이 manager가 반환됩니다.
   */
  run<T>(manager: EntityManager, fn: () => Promise<T>): Promise<T> {
    return this.storage.run(manager, fn);
  }

  /**
   * 현재 AsyncLocalStorage에 저장된 EntityManager를 반환합니다.
   * 트랜잭션 컨텍스트 외부에서 호출하면 undefined를 반환합니다.
   */
  getManager(): EntityManager | undefined {
    return this.storage.getStore();
  }
}
