import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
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

    it('deve aguardar todas as deleções pendentes antes de resolver', async () => {
      let resolveDel!: () => void;
      let delCompleted = false;
      mockRedis.del.mockImplementationOnce(
        () =>
          new Promise<number>((resolve) => {
            resolveDel = () => {
              delCompleted = true;
              resolve(1);
            };
          }),
      );

      let promiseResolved = false;
      const promise = service.delByPattern('events:list:*').then(() => {
        promiseResolved = true;
      });

      mockStream.emit('data', ['events:list:1']);
      mockStream.emit('end');

      await Promise.resolve();
      expect(delCompleted).toBe(false);
      expect(promiseResolved).toBe(false);

      resolveDel();
      await promise;

      expect(delCompleted).toBe(true);
      expect(promiseResolved).toBe(true);
    });

    it('deve logar o erro caso a deleção falhe durante o evento data', async () => {
      const loggerErrorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      const delError = new Error('Erro interno no redis.del');
      mockRedis.del.mockRejectedValueOnce(delError);

      const mockKeys = ['events:list:1'];
      const promise = service.delByPattern('events:list:*');

      mockStream.emit('data', mockKeys);
      mockStream.emit('end');

      await expect(promise).resolves.toBeUndefined();
      expect(mockRedis.del).toHaveBeenCalledWith(...mockKeys);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        'Erro ao deletar chaves do padrão "events:list:*" no Redis',
        delError,
      );
    });

    it('deve rejeitar a promise caso ocorra um erro no stream principal', async () => {
      const promise = service.delByPattern('events:list:*');

      const streamError = new Error('Erro interno no Redis Stream');
      mockStream.emit('error', streamError);

      await expect(promise).rejects.toThrow('Erro interno no Redis Stream');
    });
  });
});