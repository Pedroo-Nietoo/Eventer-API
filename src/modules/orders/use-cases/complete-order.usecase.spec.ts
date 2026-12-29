import { Test, TestingModule } from '@nestjs/testing';
import { CompleteOrderUseCase } from './complete-order.usecase';
import { CreateTicketUseCase } from '@tickets/use-cases/create-ticket.usecase';
import { DataSource } from 'typeorm';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Logger, NotFoundException } from '@nestjs/common';
import { Order } from '@orders/entities/order.entity';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';

describe('CompleteOrderUseCase', () => {
  let useCase: CompleteOrderUseCase;
  let loggerErrorSpy: jest.SpyInstance;
  let loggerWarnSpy: jest.SpyInstance;

  const mockQueryRunner = {
    connect: jest.fn(),
    release: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    manager: {
      findOne: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockCreateTicketUseCase = {
    executeWithinTransaction: jest.fn(),
    dispatchPostCommitSideEffects: jest.fn(),
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CompleteOrderUseCase,
        { provide: DataSource, useValue: mockDataSource },
        { provide: CreateTicketUseCase, useValue: mockCreateTicketUseCase },
      ],
    }).compile();

    useCase = module.get<CompleteOrderUseCase>(CompleteOrderUseCase);

    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    loggerWarnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('execute', () => {
    const orderId = 'order-1';
    const mockOrder = {
      id: orderId,
      status: OrderStatus.PAID,
      ticketTypeId: 'type-1',
      userId: 'user-1',
      quantity: 2,
      attendeeNames: ['João Silva', 'Maria Souza'],
    };

    const mockEmissionResult = {
      tickets: [{ id: 't-1' }, { id: 't-2' }],
      tokensMapping: [
        { ticketId: 't-1', token: 'tok-1', attendeeName: 'João Silva' },
        { ticketId: 't-2', token: 'tok-2', attendeeName: 'Maria Souza' },
      ],
      eventId: 'event-1',
      ticketTypeId: 'type-1',
    };

    it('deve atualizar atomicamente com WHERE status=PENDING, emitir tickets na mesma transação sem decrementar estoque e disparar efeitos após commit', async () => {
      const callOrder: string[] = [];

      mockQueryRunner.manager.update.mockImplementationOnce(() => {
        callOrder.push('updateOrder');
        return Promise.resolve({ affected: 1 });
      });
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(mockOrder)
        .mockResolvedValueOnce({ event: { id: 'event-1' } });
      mockCreateTicketUseCase.executeWithinTransaction.mockImplementationOnce(
        () => {
          callOrder.push('emitTickets');
          return Promise.resolve(mockEmissionResult);
        },
      );
      mockQueryRunner.commitTransaction.mockImplementationOnce(() => {
        callOrder.push('commit');
        return Promise.resolve();
      });
      mockCreateTicketUseCase.dispatchPostCommitSideEffects.mockImplementationOnce(
        () => {
          callOrder.push('sideEffects');
          return Promise.resolve();
        },
      );

      await useCase.execute(orderId);

      expect(mockDataSource.createQueryRunner).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.connect).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.startTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: OrderStatus.PAID },
      );
      expect(mockQueryRunner.manager.findOne).toHaveBeenNthCalledWith(
        1,
        Order,
        { where: { id: orderId } },
      );
      expect(mockQueryRunner.manager.findOne).toHaveBeenNthCalledWith(
        2,
        TicketType,
        {
          where: { id: 'type-1' },
          relations: { event: true },
          select: { event: { id: true } },
        },
      );
      expect(
        mockCreateTicketUseCase.executeWithinTransaction,
      ).toHaveBeenCalledWith(
        { ticketTypeId: 'type-1', eventId: 'event-1' },
        'user-1',
        2,
        ['João Silva', 'Maria Souza'],
        mockQueryRunner.manager,
        { skipStockDecrement: true, deferSideEffects: true },
      );
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).toHaveBeenCalledWith(
        'type-1',
        'event-1',
        mockEmissionResult.tokensMapping,
      );
      expect(callOrder).toEqual([
        'updateOrder',
        'emitTickets',
        'commit',
        'sideEffects',
      ]);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('deve ignorar o pedido (idempotência / concorrência) quando affected === 0', async () => {
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 0 });

      await useCase.execute(orderId);

      expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: OrderStatus.PAID },
      );
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.manager.findOne).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.executeWithinTransaction,
      ).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('ignorado'),
      );
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('deve realizar rollback e relançar erro se update falhar dentro da transação', async () => {
      const dbError = new Error('Falha de banco');
      mockQueryRunner.manager.update.mockRejectedValueOnce(dbError);

      await expect(useCase.execute(orderId)).rejects.toThrow(dbError);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `Erro crítico ao processar pedido ${orderId}. Transação revertida:`,
        ),
        dbError,
      );
    });

    it('deve realizar rollback se o pedido não for encontrado após o update', async () => {
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
      mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

      await expect(useCase.execute(orderId)).rejects.toThrow(
        new NotFoundException('Pedido não encontrado.'),
      );

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(
        mockCreateTicketUseCase.executeWithinTransaction,
      ).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('deve realizar rollback se lote de ingressos não for encontrado', async () => {
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(mockOrder)
        .mockResolvedValueOnce(null);

      await expect(useCase.execute(orderId)).rejects.toThrow(
        'Lote de ingressos não encontrado.',
      );

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(
        mockCreateTicketUseCase.executeWithinTransaction,
      ).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('deve realizar rollback atômico e não disparar e-mail/cache se a emissão do ticket falhar', async () => {
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(mockOrder)
        .mockResolvedValueOnce({ event: { id: 'evt-1' } });

      const catastrophicError = new Error('Erro na emissão');
      mockCreateTicketUseCase.executeWithinTransaction.mockRejectedValueOnce(
        catastrophicError,
      );

      await expect(useCase.execute(orderId)).rejects.toThrow(catastrophicError);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(
        mockCreateTicketUseCase.dispatchPostCommitSideEffects,
      ).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('não deve chamar rollbackTransaction se commit falhar após commitTransaction já ter concluído (ex.: erro no side effect)', async () => {
      mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
      mockQueryRunner.manager.findOne
        .mockResolvedValueOnce(mockOrder)
        .mockResolvedValueOnce({ event: { id: 'event-1' } });
      mockCreateTicketUseCase.executeWithinTransaction.mockResolvedValueOnce(
        mockEmissionResult,
      );
      mockQueryRunner.commitTransaction.mockResolvedValueOnce(undefined);
      mockCreateTicketUseCase.dispatchPostCommitSideEffects.mockRejectedValueOnce(
        new Error('Queue unavailable'),
      );

      await expect(useCase.execute(orderId)).rejects.toThrow(
        'Queue unavailable',
      );

      expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalledTimes(1);
    });
  });
});