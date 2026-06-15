import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { IsolationLevel } from 'typeorm/driver/types/IsolationLevel';
import { TransactionContext } from './transaction.context';

export type { IsolationLevel };

export interface RunInTransactionOptions {
  isolationLevel?: IsolationLevel;
}

/**
 * 트랜잭션 실행 서비스.
 * 중첩 트랜잭션 시 기존 컨텍스트를 재사용합니다.
 */
@Injectable()
export class TransactionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly txContext: TransactionContext,
  ) {}

  /**
   * fn을 트랜잭션 내에서 실행합니다.
   * 이미 트랜잭션 컨텍스트가 존재하면 새 트랜잭션을 열지 않고 기존 것을 재사용합니다 (중첩 트랜잭션).
   * 중첩 시 isolationLevel은 무시됩니다 (외부 트랜잭션의 격리 수준이 유지됩니다).
   */
  async runInTransaction<T>(
    fn: () => Promise<T>,
    options?: RunInTransactionOptions,
  ): Promise<T> {
    // 이미 트랜잭션 내부라면 재사용
    const existingManager = this.txContext.getManager();
    if (existingManager) {
      return fn();
    }

    // 새 트랜잭션 시작
    return this.dataSource.transaction(
      options?.isolationLevel ?? 'READ COMMITTED',
      (manager) => this.txContext.run(manager, fn),
    );
  }
}
