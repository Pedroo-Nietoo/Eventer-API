import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { CreateUserUseCase } from '@users/use-cases/create-user.usecase';
import { ListUsersUseCase } from '@users/use-cases/list-users.usecase';
import { FindUserUseCase } from '@users/use-cases/find-user.usecase';
import { UpdateUserUseCase } from '@users/use-cases/update-user.usecase';
import { DeleteUserUseCase } from '@users/use-cases/delete-user.usecase';
import { UserRole } from '@common/enums/role.enum';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';

describe('UsersController', () => {
  let controller: UsersController;
  let createUserUseCase: CreateUserUseCase;
  let listUsersUseCase: ListUsersUseCase;
  let findUserUseCase: FindUserUseCase;
  let updateUserUseCase: UpdateUserUseCase;
  let deleteUserUseCase: DeleteUserUseCase;

  const mockCreateUserUseCase = { execute: jest.fn() };
  const mockListUsersUseCase = { execute: jest.fn() };
  const mockFindUserUseCase = { execute: jest.fn() };
  const mockUpdateUserUseCase = { execute: jest.fn() };
  const mockDeleteUserUseCase = { execute: jest.fn() };

  const mockCurrentUser: AuthenticatedUser = {
    id: 'uuid-123',
    role: UserRole.USER,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: CreateUserUseCase, useValue: mockCreateUserUseCase },
        { provide: ListUsersUseCase, useValue: mockListUsersUseCase },
        { provide: FindUserUseCase, useValue: mockFindUserUseCase },
        { provide: UpdateUserUseCase, useValue: mockUpdateUserUseCase },
        { provide: DeleteUserUseCase, useValue: mockDeleteUserUseCase },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    createUserUseCase = module.get<CreateUserUseCase>(CreateUserUseCase);
    listUsersUseCase = module.get<ListUsersUseCase>(ListUsersUseCase);
    findUserUseCase = module.get<FindUserUseCase>(FindUserUseCase);
    updateUserUseCase = module.get<UpdateUserUseCase>(UpdateUserUseCase);
    deleteUserUseCase = module.get<DeleteUserUseCase>(DeleteUserUseCase);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('deve chamar CreateUserUseCase.execute com o DTO correto', async () => {
      const dto: any = { username: 'testuser', email: 'test@test.com' };
      const expectedResult: any = { id: 'uuid-123', username: 'testuser' };

      mockCreateUserUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.create(dto);

      expect(createUserUseCase.execute).toHaveBeenCalledWith(dto);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findAll', () => {
    it('deve chamar ListUsersUseCase.execute com a paginação e o currentUser corretos', async () => {
      const paginationDto: any = { page: 1, limit: 10 };
      const expectedResult: any = { data: [], meta: { totalItems: 0 } };

      mockListUsersUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findAll(paginationDto, mockCurrentUser);

      expect(listUsersUseCase.execute).toHaveBeenCalledWith(paginationDto, mockCurrentUser);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('getMe', () => {
    it('deve chamar FindUserUseCase.execute utilizando o ID do usuário logado', async () => {
      const expectedResult: any = { id: 'uuid-123', username: 'testuser' };

      mockFindUserUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.getMe(mockCurrentUser);

      expect(findUserUseCase.execute).toHaveBeenCalledWith(mockCurrentUser.id, mockCurrentUser);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findOne', () => {
    it('deve chamar FindUserUseCase.execute com o ID e o currentUser corretos', async () => {
      const id = 'uuid-123';
      const expectedResult: any = { id, username: 'testuser' };

      mockFindUserUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findOne(id, mockCurrentUser);

      expect(findUserUseCase.execute).toHaveBeenCalledWith(id, mockCurrentUser);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('update', () => {
    it('deve chamar UpdateUserUseCase.execute com o ID, DTO e currentUser corretos', async () => {
      const id = 'uuid-123';
      const dto: any = { username: 'updateduser' };
      const expectedResult: any = { id, username: 'updateduser' };

      mockUpdateUserUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.update(id, dto, mockCurrentUser);

      expect(updateUserUseCase.execute).toHaveBeenCalledWith(id, dto, mockCurrentUser);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('remove', () => {
    it('deve chamar DeleteUserUseCase.execute com o ID e currentUser corretos', async () => {
      const id = 'uuid-123';

      mockDeleteUserUseCase.execute.mockResolvedValue(undefined);

      const result = await controller.remove(id, mockCurrentUser);

      expect(deleteUserUseCase.execute).toHaveBeenCalledWith(id, mockCurrentUser);
      expect(result).toBeUndefined();
    });
  });
});