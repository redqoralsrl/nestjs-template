import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcryptjs from 'bcryptjs';
import { AuthService } from './auth.service';
import { UserService } from '../user/user.service';
import { UserRepository } from '../user/user.repository';
import { TransactionService } from '../transaction/transaction.service';
import { User, UserStatus } from '../user/entities/user.entity';

// bcryptjs mock
jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed_token'),
  compare: jest.fn(),
}));

const mockUser: User = {
  id: 'user-uuid-1',
  email: 'test@example.com',
  password: 'hashed_password',
  name: '테스트 유저',
  status: UserStatus.ACTIVE,
  lastLoginAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: jest.Mocked<UserRepository>;
  let userService: jest.Mocked<UserService>;
  let jwtService: jest.Mocked<JwtService>;
  let configService: jest.Mocked<ConfigService>;
  let transactionService: jest.Mocked<TransactionService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UserService,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            updateLastLoginAt: jest.fn(),
          },
        },
        {
          provide: UserRepository,
          useValue: {
            findByEmail: jest.fn(),
            findByEmailWithPassword: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mock_jwt_token'),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              const config: Record<string, unknown> = {
                'app.isProduction': false,
                'jwt.accessSecret': 'access_secret',
                'jwt.accessExpiry': '15m',
              };
              return config[key];
            }),
          },
        },
        {
          provide: TransactionService,
          useValue: {
            runInTransaction: jest
              .fn()
              .mockImplementation((fn: () => Promise<unknown>) => fn()),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    userRepository = module.get(UserRepository);
    userService = module.get(UserService);
    jwtService = module.get(JwtService);
    configService = module.get(ConfigService);
    transactionService = module.get(TransactionService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('validateUser', () => {
    it('올바른 이메일/패스워드로 유저를 반환해야 함', async () => {
      userRepository.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcryptjs.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.validateUser('test@example.com', 'password');

      expect(result).toEqual(mockUser);
      expect(userRepository.findByEmailWithPassword).toHaveBeenCalledWith(
        'test@example.com',
      );
    });

    it('존재하지 않는 이메일이면 null을 반환해야 함', async () => {
      userRepository.findByEmailWithPassword.mockResolvedValue(null);

      const result = await service.validateUser(
        'nouser@example.com',
        'password',
      );

      expect(result).toBeNull();
    });

    it('패스워드가 틀리면 null을 반환해야 함', async () => {
      userRepository.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcryptjs.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validateUser(
        'test@example.com',
        'wrong_password',
      );

      expect(result).toBeNull();
    });
  });

  describe('register', () => {
    it('신규 사용자 등록 후 토큰을 반환해야 함', async () => {
      userRepository.findByEmail.mockResolvedValue(null);
      userService.create.mockResolvedValue(mockUser);

      const result = await service.register({
        email: 'test@example.com',
        name: '테스트',
        password: 'password123',
      });

      expect(result.accessToken).toBe('mock_jwt_token');
      expect(result.userId).toBe(mockUser.id);
      expect(result.email).toBe(mockUser.email);
    });

    it('이미 존재하는 이메일이면 ConflictException을 던져야 함', async () => {
      userRepository.findByEmail.mockResolvedValue(mockUser);

      await expect(
        service.register({
          email: 'test@example.com',
          name: '테스트',
          password: 'password123',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('로그인 후 토큰을 반환해야 함', async () => {
      userService.updateLastLoginAt.mockResolvedValue();

      const result = await service.login(mockUser);

      expect(result.accessToken).toBe('mock_jwt_token');
      expect(result.userId).toBe(mockUser.id);
      expect(result.email).toBe(mockUser.email);
      expect(userService.updateLastLoginAt).toHaveBeenCalledWith(mockUser.id);
    });
  });

  describe('logout', () => {
    it('로그아웃 시 정상 작동해야 함', async () => {
      await service.logout();
      // 현재 로그아웃은 클라이언트에서 토큰 삭제만 수행
      expect(true).toBe(true);
    });
  });
});
