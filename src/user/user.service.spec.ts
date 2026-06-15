import { ConflictException, NotFoundException } from '@nestjs/common';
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
            findById: jest.fn(),
            save: jest.fn(),
            delete: jest.fn(),
            updateLastLoginAt: jest.fn(),
            repo: {
              createQueryBuilder: jest.fn().mockReturnValue({
                update: jest.fn().mockReturnThis(),
                set: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                andWhere: jest.fn().mockReturnThis(),
                execute: jest.fn().mockResolvedValue({ affected: 0 }),
                getCount: jest.fn().mockResolvedValue(0),
              }),
            },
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

  describe('findById', () => {
    it('유저를 찾아 반환해야 함', async () => {
      userRepository.findById.mockResolvedValue(mockUser);

      const result = await service.findById('user-uuid-1');

      expect(result).toEqual(mockUser);
    });

    it('존재하지 않으면 NotFoundException을 던져야 함', async () => {
      userRepository.findById.mockResolvedValue(null);

      await expect(service.findById('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('유저 정보를 업데이트해야 함', async () => {
      const updatedUser = { ...mockUser, name: '수정된 이름' };
      userRepository.findById.mockResolvedValue(mockUser);
      userRepository.save.mockResolvedValue(updatedUser);

      const result = await service.update('user-uuid-1', {
        name: '수정된 이름',
      });

      expect(result.name).toBe('수정된 이름');
    });
  });

  describe('remove', () => {
    it('유저를 삭제해야 함', async () => {
      userRepository.findById.mockResolvedValue(mockUser);
      userRepository.delete.mockResolvedValue();

      await service.remove('user-uuid-1');

      expect(userRepository.delete).toHaveBeenCalledWith('user-uuid-1');
    });

    it('존재하지 않는 유저 삭제 시 NotFoundException을 던져야 함', async () => {
      userRepository.findById.mockResolvedValue(null);

      await expect(service.remove('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
