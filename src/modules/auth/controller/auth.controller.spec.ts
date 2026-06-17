import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { LoginUseCase } from '@auth/use-cases/login.usecase';
import { LogoutUseCase } from '@auth/use-cases/logout.usecase';
import { RefreshTokenUseCase } from '@auth/use-cases/refresh-token.usecase';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';

describe('AuthController', () => {
  let controller: AuthController;
  let loginUseCase: LoginUseCase;
  let logoutUseCase: LogoutUseCase;
  let refreshTokenUseCase: RefreshTokenUseCase;

  const mockLoginUseCase = { execute: jest.fn() };
  const mockLogoutUseCase = { execute: jest.fn() };
  const mockRefreshTokenUseCase = { execute: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: LoginUseCase,
          useValue: mockLoginUseCase,
        },
        {
          provide: LogoutUseCase,
          useValue: mockLogoutUseCase,
        },
        {
          provide: RefreshTokenUseCase,
          useValue: mockRefreshTokenUseCase,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<AuthController>(AuthController);
    loginUseCase = module.get<LoginUseCase>(LoginUseCase);
    logoutUseCase = module.get<LogoutUseCase>(LogoutUseCase);
    refreshTokenUseCase = module.get<RefreshTokenUseCase>(RefreshTokenUseCase);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('login', () => {
    it('deve chamar LoginUseCase.execute com o usuário embutido na requisição', async () => {
      const req: any = { user: { id: 'uuid-123', role: 'USER' } };
      const expectedResult = { access_token: 'opaque-token-123', refresh_token: 'refresh-token-123' };

      mockLoginUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.login(req);

      expect(loginUseCase.execute).toHaveBeenCalledWith(req.user);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('refresh', () => {
    it('deve chamar RefreshTokenUseCase.execute com o refresh_token do body', async () => {
      const body = { refresh_token: 'old-refresh-token' };
      const expectedResult = { access_token: 'new-access-token', refresh_token: 'new-refresh-token' };

      mockRefreshTokenUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.refresh(body);

      expect(refreshTokenUseCase.execute).toHaveBeenCalledWith(body.refresh_token);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('logout', () => {
    it('deve chamar LogoutUseCase.execute com o ID do usuário injetado pelo Guard', async () => {
      const req: any = {
        user: { id: 'uuid-123', role: 'USER' }
      };

      mockLogoutUseCase.execute.mockResolvedValue(undefined);

      await controller.logout(req);

      expect(logoutUseCase.execute).toHaveBeenCalledWith('uuid-123');
    });
  });
});