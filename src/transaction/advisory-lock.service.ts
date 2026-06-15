import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource } from 'typeorm';
import { TransactionContext } from './transaction.context';

/**
 * 획득 불가 시 tryWithLock()이 던지는 에러.
 */
export class AdvisoryLockBusyException extends Error {
  constructor(key: string | bigint) {
    super(`Advisory lock busy: ${key}`);
    this.name = 'AdvisoryLockBusyException';
  }
}

/**
 * PostgreSQL Advisory Lock 서비스.
 *
 * - withLock()      : 세션 수준 블로킹 락. 획득까지 대기.
 * - tryWithLock()   : 세션 수준 논블로킹 락. 획득 불가 시 AdvisoryLockBusyException.
 * - withXactLock()  : 트랜잭션 수준 락. 트랜잭션 종료 시 자동 해제.
 *                     반드시 @Transactional() 또는 runInTransaction() 내부에서 호출.
 */
@Injectable()
export class AdvisoryLockService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly txContext: TransactionContext,
  ) {}

  async withLock<T>(key: string | bigint, fn: () => Promise<T>): Promise<T> {
    const lockId = this.toLockId(key);
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    try {
      await runner.query('SELECT pg_advisory_lock($1::bigint)', [lockId]);
      try {
        return await fn();
      } finally {
        await runner.query('SELECT pg_advisory_unlock($1::bigint)', [lockId]);
      }
    } finally {
      await runner.release();
    }
  }

  async tryWithLock<T>(key: string | bigint, fn: () => Promise<T>): Promise<T> {
    const lockId = this.toLockId(key);
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    try {
      const [{ pg_try_advisory_lock: acquired }] = (await runner.query(
        'SELECT pg_try_advisory_lock($1::bigint)',
        [lockId],
      )) as [{ pg_try_advisory_lock: boolean }];

      if (!acquired) {
        throw new AdvisoryLockBusyException(key);
      }

      try {
        return await fn();
      } finally {
        await runner.query('SELECT pg_advisory_unlock($1::bigint)', [lockId]);
      }
    } finally {
      await runner.release();
    }
  }

  async withXactLock<T>(
    key: string | bigint,
    fn: () => Promise<T>,
  ): Promise<T> {
    const manager = this.txContext.getManager();
    if (!manager) {
      throw new Error(
        'withXactLock() must be called inside a transaction (@Transactional or runInTransaction).',
      );
    }
    const lockId = this.toLockId(key);
    await manager.query('SELECT pg_advisory_xact_lock($1::bigint)', [lockId]);
    return fn();
  }

  private toLockId(key: string | bigint): string {
    if (typeof key === 'bigint') return key.toString();
    return createHash('sha256')
      .update(key)
      .digest()
      .readBigInt64BE(0)
      .toString();
  }
}
