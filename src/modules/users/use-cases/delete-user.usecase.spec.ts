import { Test, TestingModule } from '@nestjs/testing';
import { DeleteUserUseCase } from './delete-user.usecase';
import { UsersRepository } from '@users/repository/users.repository';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UserRole } from '@common/enums/role.enum';
import { LogoutUseCase } from '@auth/use-cases/logout.usecase';

describe('DeleteUserUseCase', () => {
 let useCase: DeleteUserUseCase;
 let usersRepository: UsersRepository;
 let logoutUseCase: LogoutUseCase;

 const mockUsersRepository = {
  softDelete: jest.fn(),
 };

 const mockLogoutUseCase = {
  execute: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    DeleteUserUseCase,
    {
     provide: UsersRepository,
     useValue: mockUsersRepository,
    },
    {
     provide: LogoutUseCase,
     useValue: mockLogoutUseCase,
    },
   ],
  }).compile();

  useCase = module.get<DeleteUserUseCase>(DeleteUserUseCase);
  usersRepository = module.get<UsersRepository>(UsersRepository);
  logoutUseCase = module.get<LogoutUseCase>(LogoutUseCase);
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 it('deve estar definido', () => {
  expect(useCase).toBeDefined();
 });

 describe('execute', () => {
  const userId = 'uuid-pedro-123';

  const mockAdmin: AuthenticatedUser = { id: 'admin-999', role: UserRole.ADMIN };
  const mockSelf: AuthenticatedUser = { id: userId, role: UserRole.USER };
  const mockOtherUser: AuthenticatedUser = { id: 'user-456', role: UserRole.USER };

  it('deve realizar o soft delete e chamar o logout com sucesso se for o dono do perfil', async () => {
   mockUsersRepository.softDelete.mockResolvedValueOnce({ affected: 1 });
   mockLogoutUseCase.execute.mockResolvedValueOnce(undefined);

   await expect(useCase.execute(userId, mockSelf)).resolves.not.toThrow();

   expect(mockUsersRepository.softDelete).toHaveBeenCalledWith(userId);
   expect(mockLogoutUseCase.execute).toHaveBeenCalledWith(userId);
  });

  it('deve realizar o soft delete com sucesso se for ADMIN (mesmo de outro ID)', async () => {
   mockUsersRepository.softDelete.mockResolvedValueOnce({ affected: 1 });
   mockLogoutUseCase.execute.mockResolvedValueOnce(undefined);

   await expect(useCase.execute(userId, mockAdmin)).resolves.not.toThrow();

   expect(mockUsersRepository.softDelete).toHaveBeenCalledWith(userId);
   expect(mockLogoutUseCase.execute).toHaveBeenCalledWith(userId);
  });

  it('deve lançar ForbiddenException se não for o dono e não for ADMIN', async () => {
   await expect(useCase.execute(userId, mockOtherUser)).rejects.toThrow(
    new ForbiddenException('Você não tem permissão para excluir este perfil.')
   );
   expect(mockUsersRepository.softDelete).not.toHaveBeenCalled();
   expect(mockLogoutUseCase.execute).not.toHaveBeenCalled();
  });

  it('deve lançar NotFoundException quando nenhum usuário for afetado no delete', async () => {
   mockUsersRepository.softDelete.mockResolvedValueOnce({ affected: 0 });

   await expect(useCase.execute(userId, mockSelf)).rejects.toThrow(
    new NotFoundException(`Usuário com o ID ${userId} não encontrado.`)
   );
   expect(mockLogoutUseCase.execute).not.toHaveBeenCalled();
  });

  it('deve propagar erros inesperados do repositório', async () => {
   const dbError = new Error('Database connection failed');
   mockUsersRepository.softDelete.mockRejectedValueOnce(dbError);

   await expect(useCase.execute(userId, mockSelf)).rejects.toThrow(dbError);
   expect(mockLogoutUseCase.execute).not.toHaveBeenCalled();
  });
 });
});