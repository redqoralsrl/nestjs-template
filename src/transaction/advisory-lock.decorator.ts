import { AdvisoryLockService } from './advisory-lock.service';

/**
 * 메서드를 세션 수준 Advisory Lock으로 감쌉니다.
 *
 * 사용 규약: 해당 서비스 클래스는 `public readonly advisoryLockService: AdvisoryLockService` 필드를 가져야 합니다.
 *
 * @example
 * ```typescript
 * @Injectable()
 * export class OrderService {
 *   public readonly advisoryLockService: AdvisoryLockService;
 *
 *   constructor(advisoryLockService: AdvisoryLockService) {
 *     this.advisoryLockService = advisoryLockService;
 *   }
 *
 *   @WithAdvisoryLock(LockKey.ORDER.CREATE)
 *   @Transactional()
 *   async create(dto: CreateOrderDto) { ... }
 * }
 * ```
 */
export function WithAdvisoryLock(key: string | bigint): MethodDecorator {
  return (
    _target: object,
    _propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) => {
    const originalMethod = descriptor.value as (
      ...args: unknown[]
    ) => Promise<unknown>;

    descriptor.value = async function (...args: unknown[]) {
      const svc = (this as { advisoryLockService?: AdvisoryLockService })
        .advisoryLockService;

      if (!svc) {
        throw new Error(
          `@WithAdvisoryLock() requires 'advisoryLockService' field in the class. ` +
            `Please inject AdvisoryLockService and assign it to 'public readonly advisoryLockService'.`,
        );
      }

      return svc.withLock(key, () => originalMethod.apply(this, args));
    };

    return descriptor;
  };
}
