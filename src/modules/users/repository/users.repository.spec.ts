import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersRepository } from './users.repository';
import { User } from '@users/entities/user.entity';

describe('UsersRepository', () => {
  let repository: UsersRepository;
  let typeormRepo: Repository<User>;

  const mockQueryBuilder = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    withDeleted: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };

  const mockTypeORMRepo = {
    createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    findAndCount: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    restore: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersRepository,
        {
          provide: getRepositoryToken(User),
          useValue: mockTypeORMRepo,
        },
      ],
    }).compile();

    repository = module.get<UsersRepository>(UsersRepository);
    typeormRepo = module.get<Repository<User>>(getRepositoryToken(User));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findByEmailWithPassword', () => {
    it('deve buscar um utilizador pelo e-mail com senha, permitindo contas soft-deleted', async () => {
      mockQueryBuilder.getOne.mockResolvedValueOnce({ id: '1', email: 'test@test.com' });

      await repository.findByEmailWithPassword('test@test.com');

      expect(typeormRepo.createQueryBuilder).toHaveBeenCalledWith('user');
      expect(mockQueryBuilder.addSelect).toHaveBeenCalledWith('user.deletedAt');
      expect(mockQueryBuilder.withDeleted).toHaveBeenCalled();
      expect(mockQueryBuilder.getOne).toHaveBeenCalled();
    });
  });

  describe('findByEmailWithDeleted', () => {
    it('deve buscar um usuário pelo e-mail permitindo registros deletados logicamente (soft delete)', async () => {
      const email = 'testuser@example.com';
      const expectedUser = { id: 'uuid-123', email };

      mockTypeORMRepo.findOne.mockResolvedValue(expectedUser);

      const result = await repository.findByEmailWithDeleted(email);

      expect(typeormRepo.findOne).toHaveBeenCalledWith({
        where: { email },
        withDeleted: true,
      });
      expect(result).toEqual(expectedUser);
    });

    it('deve retornar null se nenhum usuário for encontrado com o e-mail informado', async () => {
      mockTypeORMRepo.findOne.mockResolvedValue(null);

      const result = await repository.findByEmailWithDeleted('inexistente@test.com');

      expect(result).toBeNull();
    });
  });

  describe('Soft Delete & Restore', () => {
    it('deve restaurar um utilizador', async () => {
      await repository.restoreAccount('uuid-1');
      expect(typeormRepo.restore).toHaveBeenCalledWith('uuid-1');
    });

    it('deve eliminar um utilizador permanentemente (hard delete)', async () => {
      await repository.hardDelete('uuid-2');
      expect(typeormRepo.delete).toHaveBeenCalledWith('uuid-2');
    });

    it('deve encontrar utilizador com withDeleted: true', async () => {
      await repository.findByIdWithDeleted('uuid-3');
      expect(typeormRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'uuid-3' },
        withDeleted: true,
      });
    });
  });
});