import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcryptjs from 'bcryptjs';
import { TransactionService } from '../transaction/transaction.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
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

  async findById(id: string): Promise<User> {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundException('사용자를 찾을 수 없습니다.');
    }
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findByEmail(email);
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository.findByEmailWithPassword(email);
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findById(id);
    Object.assign(user, dto);
    return this.userRepository.save(user);
  }

  async updateLastLoginAt(userId: string): Promise<void> {
    await this.userRepository.updateLastLoginAt(userId);
  }

  async remove(id: string): Promise<void> {
    await this.findById(id); // 존재 여부 확인
    await this.userRepository.delete(id);
  }

  async countNewUsers(from: Date, to: Date): Promise<number> {
    return this.userRepository.countNewUsers(from, to);
  }
}
