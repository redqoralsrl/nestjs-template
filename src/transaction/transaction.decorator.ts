import {
  IsolationLevel,
  RunInTransactionOptions,
  TransactionService,
} from './transaction.service';

export interface TransactionalOptions {
  isolationLevel?: IsolationLevel;
}

/**
 * 메서드를 자동으로 트랜잭션으로 감쌉니다.
 *
 * 사용 규약: 해당 서비스 클래스는 `public readonly transactionService: TransactionService` 필드를 가져야 합니다.
 *
 * @example
 * ```typescript
 * @Injectable()
 * export class UserService {
 *   public readonly transactionService: TransactionService;
 *
 *   constructor(transactionService: TransactionService) {
 *     this.transactionService = transactionService;
 *   }
 *
 *   @Transactional()
 *   async createUser(dto: CreateUserDto): Promise<User> { ... }
 *
 *   @Transactional({ isolationLevel: 'REPEATABLE READ' })
 *   async settle(): Promise<void> { ... }
 * }
 * ```
 */
export function Transactional(options?: TransactionalOptions): MethodDecorator {
  return (
    _target: object,
    _propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) => {
    const originalMethod = descriptor.value as (
      ...args: unknown[]
    ) => Promise<unknown>;

    descriptor.value = async function (...args: unknown[]) {
      const txService = (this as { transactionService?: TransactionService })
        .transactionService;

      if (!txService) {
        throw new Error(
          `@Transactional() requires 'transactionService' field in the class. ` +
            `Please inject TransactionService and assign it to 'public readonly transactionService'.`,
        );
      }

      return txService.runInTransaction(
        () => originalMethod.apply(this, args),
        options,
      );
    };

    return descriptor;
  };
}
