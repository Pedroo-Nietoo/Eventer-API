import { Test, TestingModule } from '@nestjs/testing';
import { SessionService } from './session.service';

describe('SessionService', () => {
 let service: SessionService;

 const mockPipeline = {
  set: jest.fn().mockReturnThis(),
  del: jest.fn().mockReturnThis(),
  get: jest.fn().mockReturnThis(),
  expire: jest.fn().mockReturnThis(),
  exec: jest.fn(),
 };

 const mockRedis = {
  get: jest.fn(),
  del: jest.fn(),
  multi: jest.fn().mockReturnValue(mockPipeline),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    SessionService,
    { provide: 'REDIS', useValue: mockRedis },
   ],
  }).compile();

  service = module.get<SessionService>(SessionService);
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('invalidatePreviousSession', () => {
  it('deve invalidar tokens antigos de access e refresh se existirem', async () => {
   mockRedis.get.mockResolvedValueOnce('old-access-123').mockResolvedValueOnce('old-refresh-123');
   mockPipeline.exec.mockResolvedValueOnce([]);

   await service.invalidatePreviousSession('user-1');

   expect(mockRedis.get).toHaveBeenNthCalledWith(1, 'auth:user:user-1:access');
   expect(mockRedis.get).toHaveBeenNthCalledWith(2, 'auth:user:user-1:refresh');
   expect(mockRedis.multi).toHaveBeenCalled();
   expect(mockPipeline.del).toHaveBeenCalledWith('auth:token:old-access-123');
   expect(mockPipeline.del).toHaveBeenCalledWith('auth:refresh:old-refresh-123');
   expect(mockPipeline.del).toHaveBeenCalledWith('auth:user:user-1:access', 'auth:user:user-1:refresh');
   expect(mockPipeline.exec).toHaveBeenCalled();
  });

  it('não deve deletar chaves de token individuais se não existirem', async () => {
   mockRedis.get.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
   mockPipeline.exec.mockResolvedValueOnce([]);

   await service.invalidatePreviousSession('user-1');

   expect(mockPipeline.del).not.toHaveBeenCalledWith(expect.stringContaining('auth:token:'));
   expect(mockPipeline.del).not.toHaveBeenCalledWith(expect.stringContaining('auth:refresh:'));
   expect(mockPipeline.del).toHaveBeenCalledWith('auth:user:user-1:access', 'auth:user:user-1:refresh');
   expect(mockPipeline.exec).toHaveBeenCalled();
  });
 });

 describe('createSession', () => {
  it('deve salvar as chaves na mesma transação', async () => {
   mockPipeline.exec.mockResolvedValueOnce([]);

   await service.createSession('user-1', 'access-123', 'refresh-123', 'payload');

   expect(mockRedis.multi).toHaveBeenCalled();
   expect(mockPipeline.set).toHaveBeenCalledWith('auth:token:access-123', 'payload', 'EX', 900);
   expect(mockPipeline.set).toHaveBeenCalledWith('auth:refresh:refresh-123', 'user-1', 'EX', 86400);
   expect(mockPipeline.set).toHaveBeenCalledWith('auth:user:user-1:access', 'access-123', 'EX', 900);
   expect(mockPipeline.set).toHaveBeenCalledWith('auth:user:user-1:refresh', 'refresh-123', 'EX', 86400);
   expect(mockPipeline.exec).toHaveBeenCalled();
  });
 });

 describe('getSession', () => {
  const token = 'access-123';
  const key = `auth:token:${token}`;

  it('deve retornar o payload se a sessão existir', async () => {
   mockPipeline.exec.mockResolvedValueOnce([[null, 'payload-data'], [null, 1]]);

   const result = await service.getSession(token);

   expect(result).toBe('payload-data');
   expect(mockPipeline.get).toHaveBeenCalledWith(key);
   expect(mockPipeline.expire).toHaveBeenCalledWith(key, 900);
  });

  it('deve retornar null se a sessão não existir', async () => {
   mockPipeline.exec.mockResolvedValueOnce([[null, null], [null, 0]]);
   const result = await service.getSession(token);
   expect(result).toBeNull();
  });

  it('deve retornar null se houver erro no get', async () => {
   mockPipeline.exec.mockResolvedValueOnce([[new Error(), null], [null, 0]]);
   const result = await service.getSession(token);
   expect(result).toBeNull();
  });

  it('deve retornar null se exec retornar null', async () => {
   mockPipeline.exec.mockResolvedValueOnce(null);
   const result = await service.getSession(token);
   expect(result).toBeNull();
  });
 });

 describe('validateRefreshToken', () => {
  it('deve retornar o userId se o refresh token for válido', async () => {
   mockRedis.get.mockResolvedValueOnce('user-1');
   const result = await service.validateRefreshToken('refresh-123');
   expect(result).toBe('user-1');
   expect(mockRedis.get).toHaveBeenCalledWith('auth:refresh:refresh-123');
  });
 });

 describe('deleteSession', () => {
  it('deve retornar true se deletado com sucesso', async () => {
   mockRedis.del.mockResolvedValueOnce(1);
   const result = await service.deleteSession('access-123');
   expect(result).toBe(true);
   expect(mockRedis.del).toHaveBeenCalledWith('auth:token:access-123');
  });

  it('deve retornar false se não deletado', async () => {
   mockRedis.del.mockResolvedValueOnce(0);
   const result = await service.deleteSession('access-123');
   expect(result).toBe(false);
  });
 });
});