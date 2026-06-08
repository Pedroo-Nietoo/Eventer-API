import { Test, TestingModule } from '@nestjs/testing';
import { CacheService } from './cache.service';
import { EventEmitter } from 'events';

describe('CacheService', () => {
  let service: CacheService;
  let mockStream: EventEmitter;

  const mockRedis = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    scanStream: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheService,
        {
          provide: 'REDIS',
          useValue: mockRedis,
        },
      ],
    }).compile();

    service = module.get<CacheService>(CacheService);

    mockStream = new EventEmitter();
    mockRedis.scanStream.mockReturnValue(mockStream);

    mockRedis.del.mockResolvedValue(1);
  });

  afterEach(() => {
    jest.clearAllMocks();
    mockStream.removeAllListeners();
  });

  it('deve estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('get', () => {
    it('deve retornar o dado com parse de JSON se a chave existir', async () => {
      const mockData = { id: 1, name: 'Teste' };
      mockRedis.get.mockResolvedValueOnce(JSON.stringify(mockData));

      const result = await service.get('minha-chave');

      expect(mockRedis.get).toHaveBeenCalledWith('minha-chave');
      expect(result).toEqual(mockData);
    });

    it('deve retornar null se a chave não existir', async () => {
      mockRedis.get.mockResolvedValueOnce(null);

      const result = await service.get('chave-inexistente');

      expect(mockRedis.get).toHaveBeenCalledWith('chave-inexistente');
      expect(result).toBeNull();
    });
  });

  describe('set', () => {
    it('deve salvar o valor no Redis com stringify e TTL (EX)', async () => {
      const value = { evento: 'Festa' };
      const ttl = 300;

      await service.set('nova-chave', value, ttl);

      expect(mockRedis.set).toHaveBeenCalledWith(
        'nova-chave',
        JSON.stringify(value),
        'EX',
        ttl,
      );
    });
  });

  describe('del', () => {
    it('deve deletar uma chave única passada como string', async () => {
      await service.del('chave-1');
      expect(mockRedis.del).toHaveBeenCalledWith('chave-1');
    });

    it('deve deletar múltiplas chaves se um array for passado', async () => {
      await service.del(['chave-1', 'chave-2']);
      expect(mockRedis.del).toHaveBeenCalledWith('chave-1', 'chave-2');
    });

    it('não deve chamar a função del do Redis se o array for vazio', async () => {
      await service.del([]);
      expect(mockRedis.del).not.toHaveBeenCalled();
    });
  });

  describe('delByPattern', () => {
    it('deve buscar as chaves pelo padrão (scanStream) e deletá-las se encontrar alguma', async () => {
      const mockKeys = ['events:list:1:20', 'events:list:2:20'];

      const promise = service.delByPattern('events:list:*');

      mockStream.emit('data', mockKeys);
      mockStream.emit('end');

      await promise;

      expect(mockRedis.scanStream).toHaveBeenCalledWith({ match: 'events:list:*', count: 100 });
      expect(mockRedis.del).toHaveBeenCalledWith(...mockKeys);
    });

    it('não deve chamar a função del do Redis se nenhuma chave bater com o padrão (array vazio)', async () => {
      const promise = service.delByPattern('events:list:*');

      mockStream.emit('data', []);
      mockStream.emit('end');

      await promise;

      expect(mockRedis.scanStream).toHaveBeenCalledWith({ match: 'events:list:*', count: 100 });
      expect(mockRedis.del).not.toHaveBeenCalled();
    });

    it('deve silenciar o erro (fire-and-forget) caso a deleção falhe durante o evento data', async () => {
      mockRedis.del.mockRejectedValueOnce(new Error('Erro interno no redis.del'));

      const mockKeys = ['events:list:1'];
      const promise = service.delByPattern('events:list:*');

      mockStream.emit('data', mockKeys);
      mockStream.emit('end');

      await expect(promise).resolves.toBeUndefined();
      expect(mockRedis.del).toHaveBeenCalledWith(...mockKeys);
    });

    it('deve rejeitar a promise caso ocorra um erro no stream principal', async () => {
      const promise = service.delByPattern('events:list:*');

      const streamError = new Error('Erro interno no Redis Stream');
      mockStream.emit('error', streamError);

      await expect(promise).rejects.toThrow('Erro interno no Redis Stream');
    });
  });
});