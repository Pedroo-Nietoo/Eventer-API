import { Test, TestingModule } from '@nestjs/testing';
import { SessionService } from '@infra/redis/services/session.service';
import { JwtService } from '@nestjs/jwt';
import { UsersRepository } from '@users/repository/users.repository';
import { LoginUseCase } from './login.usecase';

describe('LoginUseCase', () => {
 let useCase: LoginUseCase;
 let sessionService: SessionService;
 let jwtService: JwtService;
 let usersRepository: UsersRepository;

 const mockSessionService = {
  createSession: jest.fn(),
  invalidatePreviousSession: jest.fn(),
 };

 const mockJwtService = { signAsync: jest.fn() };

 const mockUsersRepository = {
  findByIdWithDeleted: jest.fn(),
  restoreAccount: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    LoginUseCase,
    { provide: SessionService, useValue: mockSessionService },
    { provide: JwtService, useValue: mockJwtService },
    { provide: UsersRepository, useValue: mockUsersRepository },
   ],
  }).compile();

  useCase = module.get<LoginUseCase>(LoginUseCase);
  sessionService = module.get<SessionService>(SessionService);
  jwtService = module.get<JwtService>(JwtService);
  usersRepository = module.get<UsersRepository>(UsersRepository);
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('execute', () => {
  const mockUser = { id: 'user-123', role: 'USER' } as any;
  const mockJwtToken = 'token.jwt';

  it('deve realizar login normal sem reativação de conta se não estiver eliminada', async () => {
   mockUsersRepository.findByIdWithDeleted.mockResolvedValueOnce({ id: 'user-123', deletedAt: null });
   mockSessionService.invalidatePreviousSession.mockResolvedValueOnce(undefined);
   mockJwtService.signAsync.mockResolvedValueOnce(mockJwtToken);
   mockSessionService.createSession.mockResolvedValueOnce(undefined);

   const result = await useCase.execute(mockUser);

   expect(mockUsersRepository.restoreAccount).not.toHaveBeenCalled();
   expect(mockSessionService.invalidatePreviousSession).toHaveBeenCalledWith(mockUser.id);
   expect(mockSessionService.createSession).toHaveBeenCalledWith(
    mockUser.id,
    expect.any(String),
    expect.any(String),
    mockJwtToken
   );
   expect(result).toHaveProperty('access_token');
   expect(result).toHaveProperty('refresh_token');
  });

  it('deve reativar a conta antes do login se o utilizador possuir deletedAt', async () => {
   mockUsersRepository.findByIdWithDeleted.mockResolvedValueOnce({ id: 'user-123', deletedAt: new Date() });
   mockSessionService.invalidatePreviousSession.mockResolvedValueOnce(undefined);
   mockJwtService.signAsync.mockResolvedValueOnce(mockJwtToken);
   mockSessionService.createSession.mockResolvedValueOnce(undefined);

   await useCase.execute(mockUser);

   expect(mockUsersRepository.restoreAccount).toHaveBeenCalledWith('user-123');
   expect(mockSessionService.invalidatePreviousSession).toHaveBeenCalledWith(mockUser.id);
  });
 });
});