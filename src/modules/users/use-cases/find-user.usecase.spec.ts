import { Test, TestingModule } from '@nestjs/testing';
import { FindUserUseCase } from './find-user.usecase';
import { UsersRepository } from '@users/repository/users.repository';
import { UserMapper } from '@users/mappers/user.mapper';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';

describe('FindUserUseCase', () => {
 let useCase: FindUserUseCase;
 let usersRepository: UsersRepository;

 const mockUsersRepository = {
  findById: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    FindUserUseCase,
    {
     provide: UsersRepository,
     useValue: mockUsersRepository,
    },
   ],
  }).compile();

  useCase = module.get<FindUserUseCase>(FindUserUseCase);
  usersRepository = module.get<UsersRepository>(UsersRepository);
 });

 afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
 });

 it('deve estar definido', () => {
  expect(useCase).toBeDefined();
 });

 describe('execute', () => {
  const userId = 'uuid-pedro-789';

  const mockUserEntity = {
   id: userId,
   username: 'pedronieto',
   email: 'pedro@test.com',
   role: UserRole.USER,
   createdAt: new Date(),
  };

  const mockEventCreatorEntity = {
   id: 'uuid-creator-123',
   username: 'creator',
   email: 'creator@eventos.com',
   role: UserRole.EVENT_CREATOR,
   createdAt: new Date(),
  };

  const mockResponseDto = {
   id: userId,
   username: 'pedronieto',
   email: 'pedro@test.com',
  };

  const mockSelf: AuthenticatedUser = { id: userId, role: UserRole.USER };
  const mockOtherUser: AuthenticatedUser = { id: 'outro-uuid', role: UserRole.USER };
  const mockAdmin: AuthenticatedUser = { id: 'admin-uuid', role: UserRole.ADMIN };

  it('deve retornar o perfil quando o requerente for o próprio dono do perfil (isSelf)', async () => {
   mockUsersRepository.findById.mockResolvedValueOnce(mockUserEntity);
   const mapperSpy = jest.spyOn(UserMapper, 'toResponse').mockReturnValue(mockResponseDto as any);

   const result = await useCase.execute(userId, mockSelf);

   expect(usersRepository.findById).toHaveBeenCalledWith(userId);
   expect(mapperSpy).toHaveBeenCalledWith(mockUserEntity, { includeEmail: true });
   expect(result).toEqual(mockResponseDto);
  });

  it('deve retornar o perfil quando o requerente for um ADMIN', async () => {
   mockUsersRepository.findById.mockResolvedValueOnce(mockUserEntity);
   const mapperSpy = jest.spyOn(UserMapper, 'toResponse').mockReturnValue(mockResponseDto as any);

   const result = await useCase.execute(userId, mockAdmin);

   expect(mapperSpy).toHaveBeenCalledWith(mockUserEntity, { includeEmail: true });
   expect(result).toEqual(mockResponseDto);
  });

  it('deve retornar o perfil sem email quando um usuário comum buscar um EVENT_CREATOR', async () => {
   mockUsersRepository.findById.mockResolvedValueOnce(mockEventCreatorEntity);

   const creatorResponse = { id: 'uuid-creator-123', username: 'creator' };
   const mapperSpy = jest.spyOn(UserMapper, 'toResponse').mockReturnValue(creatorResponse as any);

   const result = await useCase.execute('uuid-creator-123', mockOtherUser);

   expect(mapperSpy).toHaveBeenCalledWith(mockEventCreatorEntity, { includeEmail: false });
   expect(result).toEqual(creatorResponse);
  });

  it('deve lançar ForbiddenException se um utilizador comum tentar ver o perfil de outro utilizador comum', async () => {
   mockUsersRepository.findById.mockResolvedValueOnce(mockUserEntity);

   await expect(useCase.execute(userId, mockOtherUser)).rejects.toThrow(
    new ForbiddenException('Você não tem permissão para acessar o perfil privado deste usuário.')
   );
  });

  it('deve lançar NotFoundException quando o utilizador buscado não existir', async () => {
   mockUsersRepository.findById.mockResolvedValueOnce(null);
   const mapperSpy = jest.spyOn(UserMapper, 'toResponse');

   await expect(useCase.execute(userId, mockSelf)).rejects.toThrow(
    new NotFoundException(`Usuário com o ID ${userId} não encontrado.`)
   );

   expect(mapperSpy).not.toHaveBeenCalled();
  });

  it('deve propagar erros do repositório', async () => {
   const error = new Error('Erro de conexão com a base de dados');
   mockUsersRepository.findById.mockRejectedValueOnce(error);

   await expect(useCase.execute(userId, mockSelf)).rejects.toThrow(error);
  });
 });
});