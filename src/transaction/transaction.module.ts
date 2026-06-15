import { Global, Module } from '@nestjs/common';
import { AdvisoryLockService } from './advisory-lock.service';
import { TransactionContext } from './transaction.context';
import { TransactionService } from './transaction.service';

/**
 * 전역 트랜잭션 모듈.
 * @Global()로 등록되어 다른 모듈에서 별도 import 없이 사용 가능합니다.
 * TransactionService, AdvisoryLockService를 어디서나 주입할 수 있습니다.
 */
@Global()
@Module({
  providers: [TransactionContext, TransactionService, AdvisoryLockService],
  exports: [TransactionContext, TransactionService, AdvisoryLockService],
})
export class TransactionModule {}
