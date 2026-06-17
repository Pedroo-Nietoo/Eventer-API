import { Test, TestingModule } from '@nestjs/testing';
import { RefreshTokenUseCase } from './refresh-token.usecase';
import { SessionService } from '@infra/redis/services/session.service';
import { JwtService } from '@nestjs/jwt';
import { UsersRepository } from '@users/repository/users.repository';
import { UnauthorizedException } from '@nestjs/common';

describe('RefreshTokenUseCase', () => {
 let useCase: RefreshTokenUseCase;
 let sessionService: SessionService;
 let jwtService: JwtService;
 let usersRepository: UsersRepository;

 const mockSessionService = {
  validateRefreshToken: jest.fn(),
  invalidatePreviousSession: jest.fn(),
  createSession: jest.fn(),
 };

 const mockJwtService = { signAsync: jest.fn() };

 const mockUsersRepository = {
  findByIdWithDeleted: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    RefreshTokenUseCase,
    { provide: SessionService, useValue: mockSessionService },
    { provide: JwtService, useValue: mockJwtService },
    { provide: UsersRepository, useValue: mockUsersRepository },
   ],
  }).compile();

  useCase = module.get<RefreshTokenUseCase>(RefreshTokenUseCase);
  sessionService = module.get<SessionService>(SessionService);
  jwtService = module.get<JwtService>(JwtService);
  usersRepository = module.get<UsersRepository>(UsersRepository);
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('execute', () => {
  it('deve lançar UnauthorizedException se o token for inválido', async () => {
   mockSessionService.validateRefreshToken.mockResolvedValueOnce(null);

   await expect(useCase.execute('invalid-token')).rejects.toThrow(UnauthorizedException);
   expect(mockSessionService.validateRefreshToken).toHaveBeenCalledWith('invalid-token');
  });

  it('deve lançar UnauthorizedException se o usuário não for encontrado', async () => {
   mockSessionService.validateRefreshToken.mockResolvedValueOnce('user-123');
   mockUsersRepository.findByIdWithDeleted.mockResolvedValueOnce(null);
   mockSessionService.invalidatePreviousSession.mockResolvedValueOnce(undefined);

   await expect(useCase.execute('valid-token')).rejects.toThrow(UnauthorizedException);
   expect(mockSessionService.invalidatePreviousSession).toHaveBeenCalledWith('user-123');
  });

  it('deve lançar UnauthorizedException se a conta estiver deletada', async () => {
   mockSessionService.validateRefreshToken.mockResolvedValueOnce('user-123');
   mockUsersRepository.findByIdWithDeleted.mockResolvedValueOnce({ id: 'user-123', deletedAt: new Date() });
   mockSessionService.invalidatePreviousSession.mockResolvedValueOnce(undefined);

   await expect(useCase.execute('valid-token')).rejects.toThrow(UnauthorizedException);
   expect(mockSessionService.invalidatePreviousSession).toHaveBeenCalledWith('user-123');
  });

  it('deve rotacionar os tokens e retornar novas credenciais', async () => {
   const mockUser = { id: 'user-123', role: 'USER', deletedAt: null };
   const mockJwtToken = 'new.jwt.token';

   mockSessionService.validateRefreshToken.mockResolvedValueOnce('user-123');
   mockUsersRepository.findByIdWithDeleted.mockResolvedValueOnce(mockUser);
   mockSessionService.invalidatePreviousSession.mockResolvedValueOnce(undefined);
   mockJwtService.signAsync.mockResolvedValueOnce(mockJwtToken);
   mockSessionService.createSession.mockResolvedValueOnce(undefined);

   const result = await useCase.execute('valid-token');

   expect(mockSessionService.invalidatePreviousSession).toHaveBeenCalledWith('user-123');
   expect(mockJwtService.signAsync).toHaveBeenCalledWith({ sub: mockUser.id, role: mockUser.role });
   expect(mockSessionService.createSession).toHaveBeenCalledWith(
    mockUser.id,
    expect.any(String),
    expect.any(String),
    mockJwtToken
   );
   expect(result).toHaveProperty('access_token');
   expect(result).toHaveProperty('refresh_token');
  });
 });
});