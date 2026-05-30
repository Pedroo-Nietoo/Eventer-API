import { Test, TestingModule } from '@nestjs/testing';
import { UpdateUserUseCase } from './update-user.usecase';
import { UsersRepository } from '@users/repository/users.repository';
import { UserMapper } from '@users/mappers/user.mapper';
import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UserRole } from '@common/enums/role.enum';

jest.mock('bcrypt');

describe('UpdateUserUseCase', () => {
  let useCase: UpdateUserUseCase;
  let usersRepository: UsersRepository;

  const mockUsersRepository = {
    findById: jest.fn(),
    save: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateUserUseCase,
        {
          provide: UsersRepository,
          useValue: mockUsersRepository,
        },
      ],
    }).compile();

    useCase = module.get<UpdateUserUseCase>(UpdateUserUseCase);
    usersRepository = module.get<UsersRepository>(UsersRepository);

    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('execute', () => {
    const userId = 'user-123';
    const mockUser = {
      id: userId,
      username: 'pedro_original',
      email: 'pedro@original.com',
      password: 'old_hashed_password',
    };

    const mockAdmin: AuthenticatedUser = { id: 'admin-999', role: UserRole.ADMIN };
    const mockSelf: AuthenticatedUser = { id: userId, role: UserRole.USER };
    const mockOtherUser: AuthenticatedUser = { id: 'user-456', role: UserRole.USER };

    it('deve atualizar o usuário com sucesso quando os campos são válidos (Sendo o dono do perfil)', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce({ ...mockUser });

      const dto = { username: 'pedro_atualizado' };
      const updatedUser = { ...mockUser, username: 'pedro_atualizado' };

      mockUsersRepository.save.mockResolvedValueOnce(updatedUser);

      const mapperSpy = jest.spyOn(UserMapper, 'toResponse').mockReturnValue(updatedUser as any);

      const result = await useCase.execute(userId, dto, mockSelf);

      expect(mockUsersRepository.findById).toHaveBeenCalledWith(userId);
      expect(mockUsersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ username: 'pedro_atualizado' }),
      );
      expect(mapperSpy).toHaveBeenCalledWith(updatedUser);
      expect(result).toEqual(updatedUser);
    });

    it('deve atualizar o usuário com sucesso se o usuário for ADMIN', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce({ ...mockUser });
      mockUsersRepository.save.mockResolvedValueOnce({ ...mockUser, username: 'novo' });

      await expect(useCase.execute(userId, { username: 'novo' }, mockAdmin)).resolves.toBeDefined();
    });

    it('deve lançar ForbiddenException se não for dono e não for ADMIN', async () => {
      await expect(useCase.execute(userId, { username: 'novo' }, mockOtherUser)).rejects.toThrow(
        new ForbiddenException('Você não tem permissão para alterar este perfil.')
      );
      expect(mockUsersRepository.findById).not.toHaveBeenCalled();
    });

    it('deve retornar o próprio usuário sem chamar o save() caso o DTO esteja vazio', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce({ ...mockUser });
      const mapperSpy = jest.spyOn(UserMapper, 'toResponse').mockReturnValue(mockUser as any);

      const result = await useCase.execute(userId, {}, mockSelf);

      expect(mockUsersRepository.save).not.toHaveBeenCalled();
      expect(result).toEqual(mockUser);
      mapperSpy.mockRestore();
    });

    it('deve realizar o hash da senha caso a senha seja informada no DTO', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce({ ...mockUser });

      const newPassword = 'nova_senha_segura';
      const newHashedPassword = 'new_hashed_password';

      (bcrypt.hash as jest.Mock).mockResolvedValueOnce(newHashedPassword);
      mockUsersRepository.save.mockResolvedValueOnce({ ...mockUser, password: newHashedPassword });

      await useCase.execute(userId, { password: newPassword }, mockSelf);

      expect(bcrypt.hash).toHaveBeenCalledWith(newPassword, 10);
      expect(mockUsersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ password: newHashedPassword }),
      );
    });

    it('deve lançar ConflictException em caso de violação de e-mail único (código 23505 ou ER_DUP_ENTRY)', async () => {
      mockUsersRepository.findById.mockResolvedValue({ ...mockUser });

      const pgError = { code: '23505' };
      const mysqlError = { code: 'ER_DUP_ENTRY' };

      mockUsersRepository.save.mockRejectedValueOnce(pgError);
      await expect(useCase.execute(userId, { email: 'dup@test.com' }, mockSelf))
        .rejects.toThrow(ConflictException);

      mockUsersRepository.save.mockRejectedValueOnce(mysqlError);
      await expect(useCase.execute(userId, { email: 'dup@test.com' }, mockSelf))
        .rejects.toThrow(ConflictException);
    });

    it('deve lançar NotFoundException se o usuário não existir', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce(null);

      await expect(useCase.execute(userId, { username: 'teste' }, mockSelf)).rejects.toThrow(
        new NotFoundException(`Usuário com o ID ${userId} não encontrado.`),
      );
    });

    it('deve lançar InternalServerErrorException e logar se houver um erro genérico', async () => {
      mockUsersRepository.findById.mockResolvedValueOnce({ ...mockUser });

      const genericError = { code: 'OTHER_ERROR' };
      mockUsersRepository.save.mockRejectedValueOnce(genericError);

      const loggerSpy = jest.spyOn(Logger.prototype, 'error');

      await expect(useCase.execute(userId, { username: 'erro' }, mockSelf))
        .rejects.toThrow(InternalServerErrorException);

      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining(`Erro ao atualizar usuário ID=${userId}`),
        expect.any(String),
      );
    });
  });
});