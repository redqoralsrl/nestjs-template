import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BaseRepository } from '../database/base.repository';
import { TransactionContext } from '../transaction/transaction.context';
import { User } from './entities/user.entity';

@Injectable()
export class UserRepository extends BaseRepository<User> {
  constructor(dataSource: DataSource, txContext: TransactionContext) {
    super(User, dataSource, txContext);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.repo.findOne({ where: { email } });
  }

  /**
   * password 필드는 select: false이므로 명시적으로 선택해야 합니다.
   */
  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .getOne();
  }

  async updateLastLoginAt(userId: string): Promise<void> {
    await this.repo.update(userId, { lastLoginAt: new Date() });
  }

  async countNewUsers(from: Date, to: Date): Promise<number> {
    return this.repo
      .createQueryBuilder('user')
      .where('user.createdAt BETWEEN :from AND :to', { from, to })
      .getCount();
  }
}
