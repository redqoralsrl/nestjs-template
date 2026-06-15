import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserService } from './user.service';
import { UserRepository } from './user.repository';
import { TransactionService } from '../transaction/transaction.service';
import { User, UserStatus } from './entities/user.entity';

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

describe('UserService', () => {
  let service: UserService;
  let userRepository: jest.Mocked<UserRepository>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: UserRepository,
          useValue: {
            findByEmail: jest.fn(),
            save: jest.fn(),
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

    service = module.get<UserService>(UserService);
    userRepository = module.get(UserRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('새 유저를 생성하고 반환해야 함', async () => {
      userRepository.findByEmail.mockResolvedValue(null);
      userRepository.save.mockResolvedValue(mockUser);

      const result = await service.create({
        email: 'test@example.com',
        name: '테스트 유저',
        password: 'password123',
      });

      expect(result).toEqual(mockUser);
      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'test@example.com',
          name: '테스트 유저',
          status: UserStatus.ACTIVE,
        }),
      );
    });

    it('이미 존재하는 이메일이면 ConflictException을 던져야 함', async () => {
      userRepository.findByEmail.mockResolvedValue(mockUser);

      await expect(
        service.create({
          email: 'test@example.com',
          name: '테스트',
          password: 'password123',
        }),
      ).rejects.toThrow(ConflictException);

      expect(userRepository.save).not.toHaveBeenCalled();
    });
  });
});
