import { Test, TestingModule } from '@nestjs/testing';
import { ListUsersUseCase } from './list-users.usecase';
import { UsersRepository } from '@users/repository/users.repository';
import { UserMapper } from '@users/mappers/user.mapper';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { UserRole } from '@common/enums/role.enum';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';

describe('ListUsersUseCase', () => {
 let useCase: ListUsersUseCase;
 let usersRepository: UsersRepository;

 const mockUsersRepository = {
  findPaginated: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    ListUsersUseCase,
    {
     provide: UsersRepository,
     useValue: mockUsersRepository,
    },
   ],
  }).compile();

  useCase = module.get<ListUsersUseCase>(ListUsersUseCase);
  usersRepository = module.get<UsersRepository>(UsersRepository);
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 it('deve estar definido', () => {
  expect(useCase).toBeDefined();
 });

 describe('execute', () => {
  const mockUsers = [
   { id: '1', username: 'user1', email: 'u1@test.com', role: UserRole.EVENT_CREATOR },
   { id: '2', username: 'user2', email: 'u2@test.com', role: UserRole.EVENT_CREATOR },
  ];

  const mockResponseList = [
   { id: '1', username: 'user1' },
   { id: '2', username: 'user2' },
  ];

  const mockAdmin: AuthenticatedUser = { id: 'admin-1', role: UserRole.ADMIN };
  const mockUser: AuthenticatedUser = { id: 'user-1', role: UserRole.USER };

  it('deve retornar lista de todos os usuários (filtro vazio) se quem busca for ADMIN', async () => {
   const paginationDto: PaginationDto = { page: 2, limit: 10 };
   const totalItems = 25;

   mockUsersRepository.findPaginated.mockResolvedValueOnce([mockUsers, totalItems]);
   const mapperSpy = jest.spyOn(UserMapper, 'toResponseList').mockReturnValue(mockResponseList as any);

   const result = await useCase.execute(paginationDto, mockAdmin);

   expect(mockUsersRepository.findPaginated).toHaveBeenCalledWith(
    10,
    10,
    {}
   );

   expect(mapperSpy).toHaveBeenCalledWith(mockUsers);
   expect(result.data).toEqual(mockResponseList);
   expect(result.meta).toEqual({
    totalItems: 25,
    itemCount: 2,
    itemsPerPage: 10,
    totalPages: 3,
    currentPage: 2,
   });
  });

  it('deve retornar apenas EVENT_CREATORS sem email se quem busca for um usuário comum', async () => {
   const paginationDto: PaginationDto = { page: 1, limit: 20 };
   const totalItems = 2;

   mockUsersRepository.findPaginated.mockResolvedValueOnce([mockUsers, totalItems]);

   const result = await useCase.execute(paginationDto, mockUser);

   expect(mockUsersRepository.findPaginated).toHaveBeenCalledWith(
    0,
    20,
    { role: UserRole.EVENT_CREATOR }
   );
   expect(result.data).toEqual([
    { id: '1', username: 'user1', profilePicture: undefined },
    { id: '2', username: 'user2', profilePicture: undefined },
   ]);
   expect('email' in result.data[0]).toBe(false);
  });

  it('deve manter o próprio email ao listar EVENT_CREATORS quando o solicitante for um deles', async () => {
   const paginationDto: PaginationDto = { page: 1, limit: 20 };
   const totalItems = 2;
   const mockEventCreator: AuthenticatedUser = { id: '1', role: UserRole.EVENT_CREATOR };

   mockUsersRepository.findPaginated.mockResolvedValueOnce([mockUsers, totalItems]);

   const result = await useCase.execute(paginationDto, mockEventCreator);

   expect(result.data[0].email).toBe('u1@test.com');
   expect('email' in result.data[1]).toBe(false);
  });

  it('deve aplicar valores padrão de skip e take quando paginationDto for vazio', async () => {
   mockUsersRepository.findPaginated.mockResolvedValueOnce([[], 0]);

   await useCase.execute({}, mockUser);

   expect(mockUsersRepository.findPaginated).toHaveBeenCalledWith(
    0,
    20,
    { role: UserRole.EVENT_CREATOR }
   );
  });

  it('deve lidar corretamente com casos em que o repositório retorna uma lista vazia', async () => {
   mockUsersRepository.findPaginated.mockResolvedValueOnce([[], 0]);
   jest.spyOn(UserMapper, 'toResponseList').mockReturnValue([]);

   const result = await useCase.execute({ page: 1, limit: 10 }, mockAdmin);

   expect(result.data).toEqual([]);
   expect(result.meta.totalPages).toBe(0);
   expect(result.meta.totalItems).toBe(0);
  });
 });
});