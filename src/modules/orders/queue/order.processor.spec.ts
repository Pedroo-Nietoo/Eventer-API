import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Order } from '@orders/entities/order.entity';
import { CompleteOrderUseCase } from '@orders/use-cases/complete-order.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { OrdersProcessor } from './order.processor';

describe('OrdersProcessor', () => {
  let processor: OrdersProcessor;
  let completeOrderUseCase: CompleteOrderUseCase;
  let ticketTypesRepository: TicketTypesRepository;
  let loggerErrorSpy: jest.SpyInstance;
  let loggerWarnSpy: jest.SpyInstance;
  let loggerLogSpy: jest.SpyInstance;

  const mockCompleteOrderUseCase = {
    execute: jest.fn(),
  };

  const mockEntityManager = {
    findOne: jest.fn(),
    update: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest
      .fn()
      .mockImplementation(async (cb: (manager: typeof mockEntityManager) => Promise<void>) =>
        cb(mockEntityManager),
      ),
  };

  const mockTicketTypesRepository = {
    incrementStock: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersProcessor,
        {
          provide: CompleteOrderUseCase,
          useValue: mockCompleteOrderUseCase,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: TicketTypesRepository,
          useValue: mockTicketTypesRepository,
        },
      ],
    }).compile();

    processor = module.get<OrdersProcessor>(OrdersProcessor);
    completeOrderUseCase = module.get<CompleteOrderUseCase>(CompleteOrderUseCase);
    ticketTypesRepository = module.get<TicketTypesRepository>(TicketTypesRepository);

    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    loggerWarnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    loggerLogSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(processor).toBeDefined();
  });

  describe('process', () => {
    const orderId = 'uuid-pedido-123';

    it('deve rotear complete-order-job para CompleteOrderUseCase.execute', async () => {
      const mockJob = {
        name: 'complete-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;

      mockCompleteOrderUseCase.execute.mockResolvedValueOnce(undefined);

      await processor.process(mockJob);

      expect(completeOrderUseCase.execute).toHaveBeenCalledTimes(1);
      expect(completeOrderUseCase.execute).toHaveBeenCalledWith(orderId);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('deve logar o erro e relançar a exceção em caso de falha no complete-order-job', async () => {
      const mockJob = {
        name: 'complete-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;
      const error = new Error('Falha técnica no Use Case');
      mockCompleteOrderUseCase.execute.mockRejectedValueOnce(error);

      await expect(processor.process(mockJob)).rejects.toThrow(error);

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `Erro ao processar Job de finalização do pedido ${orderId}:`,
        ),
        error,
      );
    });

    it('deve rotear expire-order-job para expirar pedido PENDING e devolver estoque atomicamente', async () => {
      const mockJob = {
        name: 'expire-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;
      const mockOrder = {
        id: orderId,
        ticketTypeId: 'ticket-type-1',
        quantity: 3,
        status: OrderStatus.PENDING,
      };

      mockEntityManager.findOne.mockResolvedValueOnce(mockOrder);
      mockEntityManager.update.mockResolvedValueOnce({ affected: 1 });
      mockTicketTypesRepository.incrementStock.mockResolvedValueOnce(undefined);

      await processor.process(mockJob);

      expect(completeOrderUseCase.execute).not.toHaveBeenCalled();
      expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
      expect(mockEntityManager.findOne).toHaveBeenCalledWith(Order, {
        where: { id: orderId },
      });
      expect(mockEntityManager.update).toHaveBeenCalledWith(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: OrderStatus.EXPIRED },
      );
      expect(ticketTypesRepository.incrementStock).toHaveBeenCalledWith(
        'ticket-type-1',
        3,
        mockEntityManager,
      );
      expect(loggerLogSpy).toHaveBeenCalledWith(
        `Pedido ${orderId} expirado via webhook e estoque devolvido.`,
      );
    });

    it('não deve devolver estoque nem concluir pedido se expire-order-job encontrar pedido inexistente', async () => {
      const mockJob = {
        name: 'expire-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;

      mockEntityManager.findOne.mockResolvedValueOnce(null);

      await processor.process(mockJob);

      expect(completeOrderUseCase.execute).not.toHaveBeenCalled();
      expect(mockEntityManager.update).not.toHaveBeenCalled();
      expect(ticketTypesRepository.incrementStock).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        `Pedido ${orderId} não encontrado para expiração. Ignorando.`,
      );
    });

    it('não deve devolver estoque se expire-order-job encontrar pedido que não está mais PENDING (affected = 0)', async () => {
      const mockJob = {
        name: 'expire-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;

      mockEntityManager.findOne.mockResolvedValueOnce({
        id: orderId,
        ticketTypeId: 'ticket-type-1',
        quantity: 2,
        status: OrderStatus.PAID,
      });
      mockEntityManager.update.mockResolvedValueOnce({ affected: 0 });

      await processor.process(mockJob);

      expect(completeOrderUseCase.execute).not.toHaveBeenCalled();
      expect(ticketTypesRepository.incrementStock).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        `Pedido ${orderId} ignorado na expiração (Status atual: ${OrderStatus.PAID}).`,
      );
    });

    it('deve logar o erro e relançar a exceção em caso de falha no expire-order-job', async () => {
      const mockJob = {
        name: 'expire-order-job',
        data: { orderId },
      } as Job<{ orderId: string }>;
      const error = new Error('Erro de banco');
      mockDataSource.transaction.mockRejectedValueOnce(error);

      await expect(processor.process(mockJob)).rejects.toThrow(error);

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `Erro ao processar Job de expiração do pedido ${orderId}:`,
        ),
        error,
      );
    });

    it('deve logar warning e ignorar jobs com nome desconhecido sem concluir o pedido', async () => {
      const mockJob = {
        name: 'unknown-job',
        data: { orderId },
      } as Job<{ orderId: string }>;

      await processor.process(mockJob);

      expect(completeOrderUseCase.execute).not.toHaveBeenCalled();
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        `Job desconhecido recebido na fila orders-queue: unknown-job (orderId: ${orderId}). Ignorando.`,
      );
    });
  });
});