import { ConflictException, Injectable } from '@nestjs/common';
import * as bcryptjs from 'bcryptjs';
import { Transactional } from '../transaction/transaction.decorator';
import { TransactionService } from '../transaction/transaction.service';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserStatus } from './entities/user.entity';
import { UserRepository } from './user.repository';

@Injectable()
export class UserService {
  /** @Transactional() 데코레이터 사용을 위한 필수 필드 */
  public readonly transactionService: TransactionService;

  constructor(
    private readonly userRepository: UserRepository,
    transactionService: TransactionService,
  ) {
    this.transactionService = transactionService;
  }

  @Transactional({ isolationLevel: 'READ COMMITTED' })
  async create(dto: CreateUserDto): Promise<User> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('이미 사용 중인 이메일입니다.');
    }

    const hashedPassword = await bcryptjs.hash(dto.password, 12);
    return this.userRepository.save({
      email: dto.email,
      name: dto.name,
      password: hashedPassword,
      status: UserStatus.ACTIVE,
    });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository.findByEmailWithPassword(email);
  }

  async updateLastLoginAt(userId: string): Promise<void> {
    await this.userRepository.updateLastLoginAt(userId);
  }

  async countNewUsers(from: Date, to: Date): Promise<number> {
    return this.userRepository.countNewUsers(from, to);
  }
}
