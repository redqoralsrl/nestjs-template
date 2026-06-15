import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcryptjs from 'bcryptjs';
import type { JwtPayload } from '../common/decorators/current-user.decorator';
import { Transactional } from '../transaction/transaction.decorator';
import { TransactionService } from '../transaction/transaction.service';
import { User } from '../user/entities/user.entity';
import { UserRepository } from '../user/user.repository';
import { UserService } from '../user/user.service';
import { RegisterDto } from './dto/register.dto';
import { TokenResponseDto } from './dto/token-response.dto';

@Injectable()
export class AuthService {
  /** @Transactional() 데코레이터 사용을 위한 필수 필드 */
  public readonly transactionService: TransactionService;

  constructor(
    private readonly userService: UserService,
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    transactionService: TransactionService,
  ) {
    this.transactionService = transactionService;
  }

  /**
   * 이메일/패스워드 검증 (LocalStrategy에서 호출)
   */
  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.userRepository.findByEmailWithPassword(email);
    if (!user) return null;

    const isPasswordValid = await bcryptjs.compare(password, user.password);
    if (!isPasswordValid) return null;

    return user;
  }

  /**
   * 회원가입 + 토큰 발급
   */
  @Transactional()
  async register(dto: RegisterDto): Promise<TokenResponseDto> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('이미 사용 중인 이메일입니다.');
    }

    const user = await this.userService.create(dto);
    return this.issueTokens(user);
  }

  /**
   * 로그인 + 토큰 발급
   */
  @Transactional()
  async login(user: User): Promise<TokenResponseDto> {
    await this.userService.updateLastLoginAt(user.id);
    return this.issueTokens(user);
  }

  /**
   * 로그아웃
   */
  async logout(): Promise<void> {
    // 로그아웃 로직 (현재는 클라이언트에서 토큰 삭제만 수행)
  }

  /**
   * Access Token 발급 (내부 메서드)
   */
  private issueTokens(user: User): TokenResponseDto {
    const payload: JwtPayload = { sub: user.id, email: user.email };

    // Access Token (15분)

    const accessToken = this.jwtService.sign(payload as any, {
      secret: this.configService.get<string>('jwt.accessSecret') ?? '',
      expiresIn: (this.configService.get<string>('jwt.accessExpiry') ??
        '15m') as any,
    });

    return {
      accessToken,
      userId: user.id,
      email: user.email,
    };
  }
}
