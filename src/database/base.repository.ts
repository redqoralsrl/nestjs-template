import {
  DataSource,
  EntityManager,
  EntityTarget,
  FindManyOptions,
  FindOneOptions,
  Repository,
} from 'typeorm';
import { TransactionContext } from '../transaction/transaction.context';

/**
 * TransactionContext를 인식하는 베이스 레포지토리.
 * 트랜잭션 컨텍스트 내에서 자동으로 트랜잭션 EntityManager를 사용합니다.
 */
export abstract class BaseRepository<T extends object> {
  constructor(
    protected readonly entity: EntityTarget<T>,
    protected readonly dataSource: DataSource,
    protected readonly txContext: TransactionContext,
  ) {}

  /**
   * 현재 트랜잭션 EntityManager 또는 기본 EntityManager 반환
   */
  protected get manager(): EntityManager {
    return this.txContext.getManager() ?? this.dataSource.manager;
  }

  /**
   * 현재 컨텍스트에 맞는 Repository 반환
   */
  get repo(): Repository<T> {
    return this.manager.getRepository(this.entity);
  }

  async findById(id: string | number): Promise<T | null> {
    return this.repo.findOneBy({ id } as any);
  }

  async findOne(options: FindOneOptions<T>): Promise<T | null> {
    return this.repo.findOne(options);
  }

  async findMany(options?: FindManyOptions<T>): Promise<T[]> {
    return this.repo.find(options);
  }

  async save(entity: Partial<T>): Promise<T> {
    return this.repo.save(entity as T);
  }

  async saveMany(entities: Partial<T>[]): Promise<T[]> {
    return this.repo.save(entities as T[]);
  }

  async delete(id: string | number): Promise<void> {
    await this.repo.delete(id);
  }

  async count(options?: FindManyOptions<T>): Promise<number> {
    return this.repo.count(options);
  }

  async exists(options: FindOneOptions<T>): Promise<boolean> {
    const count = await this.repo.count({ where: options.where });
    return count > 0;
  }
}
