import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { UpdateOrderUseCase } from './update-order.usecase';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import { OrderMapper } from '@orders/mappers/order.mapper';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Order } from '@orders/entities/order.entity';
import { Ticket, TicketStatus } from '@tickets/entities/ticket.entity';
import { UpdateOrderDto } from '@orders/dto/update-order.dto';

describe('UpdateOrderUseCase', () => {
  let useCase: UpdateOrderUseCase;

  const mockManager = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  } as unknown as jest.Mocked<
    Pick<EntityManager, 'findOne' | 'find' | 'update' | 'count'>
  >;

  const mockTicketTypesRepository = {
    incrementStock: jest.fn(),
  };

  const mockDataSource = {
    transaction: jest.fn(),
  };

  const orderId = 'order-123';
  const baseOrder: Order = {
    id: orderId,
    userId: 'user-1',
    ticketTypeId: 'ticket-type-1',
    quantity: 2,
    totalPrice: 100,
    unitPrice: 50,
    status: OrderStatus.PENDING,
  } as Order;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateOrderUseCase,
        { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    useCase = module.get<UpdateOrderUseCase>(UpdateOrderUseCase);

    mockDataSource.transaction.mockImplementation(
      async (cb: (manager: EntityManager) => Promise<unknown>) =>
        cb(mockManager as unknown as EntityManager),
    );

    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest
      .spyOn(OrderMapper, 'toResponse')
      .mockImplementation((val) => val as never);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('deve adquirir lock pessimista sem joins e lançar NotFoundException se o pedido não existir', async () => {
    mockManager.findOne.mockResolvedValueOnce(null);

    await expect(
      useCase.execute(orderId, { status: OrderStatus.PAID }),
    ).rejects.toThrow(
      new NotFoundException(`Pedido com o ID ${orderId} não encontrado.`),
    );

    expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
    expect(mockManager.findOne).toHaveBeenCalledWith(Order, {
      where: { id: orderId },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('deve retornar o pedido original se o DTO for vazio', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });

    const result = await useCase.execute(orderId, {} as UpdateOrderDto);

    expect(mockManager.update).not.toHaveBeenCalled();
    expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
    expect(result).toEqual(baseOrder);
  });

  it('deve atualizar campos sem mudar status usando UPDATE condicional dentro da transação', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockResolvedValueOnce({ affected: 1 } as never);

    const result = await useCase.execute(orderId, { quantity: 5 });

    expect(mockManager.update).toHaveBeenCalledWith(
      Order,
      { id: orderId, status: OrderStatus.PENDING },
      { quantity: 5 },
    );
    expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ quantity: 5 }));
  });

  it('deve mapear attendees para attendeeNames ao atualizar campos sem enviar attendees para o update', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockResolvedValueOnce({ affected: 1 } as never);

    const result = await useCase.execute(orderId, {
      attendees: ['Ana Souza', 'Carlos Lima'],
    });

    expect(mockManager.update).toHaveBeenCalledWith(
      Order,
      { id: orderId, status: OrderStatus.PENDING },
      { attendeeNames: ['Ana Souza', 'Carlos Lima'] },
    );
    const updateArg = mockManager.update.mock.calls[0][2] as Record<
      string,
      unknown
    >;
    expect(updateArg).not.toHaveProperty('attendees');
    expect(result).toEqual(
      expect.objectContaining({ attendeeNames: ['Ana Souza', 'Carlos Lima'] }),
    );
  });

  it('deve retornar sem UPDATE se o novo status for igual ao atual e não houver outros campos', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });

    const result = await useCase.execute(orderId, {
      status: OrderStatus.PENDING,
    });

    expect(mockManager.update).not.toHaveBeenCalled();
    expect(result).toEqual(baseOrder);
  });

  it('deve permitir transição PENDING -> PAID sem devolver estoque nem cancelar tickets', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockResolvedValueOnce({ affected: 1 } as never);

    const result = await useCase.execute(orderId, { status: OrderStatus.PAID });

    expect(mockManager.update).toHaveBeenCalledWith(
      Order,
      { id: orderId, status: OrderStatus.PENDING },
      { status: OrderStatus.PAID },
    );
    expect(mockManager.count).not.toHaveBeenCalled();
    expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ status: OrderStatus.PAID }));
  });

  it.each([OrderStatus.CANCELLED, OrderStatus.EXPIRED, OrderStatus.FAILED])(
    'deve devolver estoque atomicamente na transição PENDING -> %s',
    async (targetStatus) => {
      mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
      mockManager.update.mockResolvedValueOnce({ affected: 1 } as never);
      mockTicketTypesRepository.incrementStock.mockResolvedValueOnce(undefined);

      const result = await useCase.execute(orderId, { status: targetStatus });

      expect(mockManager.update).toHaveBeenCalledWith(
        Order,
        { id: orderId, status: OrderStatus.PENDING },
        { status: targetStatus },
      );
      expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
        baseOrder.ticketTypeId,
        baseOrder.quantity,
        mockManager,
      );
      expect(mockManager.count).not.toHaveBeenCalled();
      expect(result).toEqual(expect.objectContaining({ status: targetStatus }));
    },
  );

  it.each([OrderStatus.CANCELLED, OrderStatus.REFUNDED])(
    'deve cancelar até order.quantity tickets VALID (In(ids)) e devolver estoque na transição PAID -> %s quando não houver tickets USED',
    async (targetStatus) => {
      mockManager.findOne.mockResolvedValueOnce({
        ...baseOrder,
        status: OrderStatus.PAID,
      });
      mockManager.count.mockResolvedValueOnce(0);
      mockManager.update
        .mockResolvedValueOnce({ affected: 1 } as never)
        .mockResolvedValueOnce({ affected: 2 } as never);
      mockManager.find.mockResolvedValueOnce([
        { id: 'ticket-a' },
        { id: 'ticket-b' },
      ] as Ticket[]);
      mockTicketTypesRepository.incrementStock.mockResolvedValueOnce(undefined);

      const result = await useCase.execute(orderId, { status: targetStatus });

      expect(mockManager.count).toHaveBeenCalledWith(Ticket, {
        where: {
          user: { id: baseOrder.userId },
          ticketType: { id: baseOrder.ticketTypeId },
          status: TicketStatus.USED,
        },
      });
      expect(mockManager.update).toHaveBeenNthCalledWith(
        1,
        Order,
        { id: orderId, status: OrderStatus.PAID },
        { status: targetStatus },
      );
      expect(mockManager.find).toHaveBeenCalledWith(Ticket, {
        where: {
          user: { id: baseOrder.userId },
          ticketType: { id: baseOrder.ticketTypeId },
          status: TicketStatus.VALID,
        },
        take: baseOrder.quantity,
        order: { createdAt: 'ASC' },
      });
      expect(mockManager.update).toHaveBeenNthCalledWith(
        2,
        Ticket,
        { id: In(['ticket-a', 'ticket-b']) },
        { status: TicketStatus.CANCELLED },
      );
      expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
        baseOrder.ticketTypeId,
        baseOrder.quantity,
        mockManager,
      );
      expect(result).toEqual(expect.objectContaining({ status: targetStatus }));
    },
  );

  it('não deve chamar update em Ticket se não houver tickets VALID ao cancelar pedido PAID', async () => {
    mockManager.findOne.mockResolvedValueOnce({
      ...baseOrder,
      status: OrderStatus.PAID,
    });
    mockManager.count.mockResolvedValueOnce(0);
    mockManager.update.mockResolvedValueOnce({ affected: 1 } as never);
    mockManager.find.mockResolvedValueOnce([]);
    mockTicketTypesRepository.incrementStock.mockResolvedValueOnce(undefined);

    await useCase.execute(orderId, { status: OrderStatus.REFUNDED });

    expect(mockManager.find).toHaveBeenCalledTimes(1);
    expect(mockManager.update).toHaveBeenCalledTimes(1);
    expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
      baseOrder.ticketTypeId,
      baseOrder.quantity,
      mockManager,
    );
  });

  it.each([OrderStatus.CANCELLED, OrderStatus.REFUNDED])(
    'deve bloquear PAID -> %s com ConflictException se houver ingressos USED',
    async (targetStatus) => {
      mockManager.findOne.mockResolvedValueOnce({
        ...baseOrder,
        status: OrderStatus.PAID,
      });
      mockManager.count.mockResolvedValueOnce(1);

      await expect(
        useCase.execute(orderId, { status: targetStatus }),
      ).rejects.toThrow(ConflictException);

      expect(mockManager.update).not.toHaveBeenCalled();
      expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
    },
  );

  it.each([
    [OrderStatus.PAID, OrderStatus.PENDING],
    [OrderStatus.PAID, OrderStatus.EXPIRED],
    [OrderStatus.PAID, OrderStatus.FAILED],
    [OrderStatus.CANCELLED, OrderStatus.PENDING],
    [OrderStatus.CANCELLED, OrderStatus.PAID],
    [OrderStatus.EXPIRED, OrderStatus.PENDING],
    [OrderStatus.EXPIRED, OrderStatus.PAID],
    [OrderStatus.FAILED, OrderStatus.PENDING],
    [OrderStatus.REFUNDED, OrderStatus.PAID],
    [OrderStatus.REFUNDED, OrderStatus.CANCELLED],
  ])(
    'deve bloquear transição inválida %s -> %s com ConflictException',
    async (fromStatus, toStatus) => {
      mockManager.findOne.mockResolvedValueOnce({
        ...baseOrder,
        status: fromStatus,
      });

      await expect(
        useCase.execute(orderId, { status: toStatus }),
      ).rejects.toThrow(
        new ConflictException(
          `Transição de status inválida de ${fromStatus} para ${toStatus}.`,
        ),
      );

      expect(mockManager.update).not.toHaveBeenCalled();
      expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
    },
  );

  it('deve lançar ConflictException se UPDATE condicional retornar affected = 0 (concorrência)', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockResolvedValueOnce({ affected: 0 } as never);

    await expect(
      useCase.execute(orderId, { status: OrderStatus.CANCELLED }),
    ).rejects.toThrow(ConflictException);

    expect(mockTicketTypesRepository.incrementStock).not.toHaveBeenCalled();
  });

  it('deve lançar InternalServerErrorException e logar stack trace se ocorrer erro inesperado (Error)', async () => {
    const dbError = new Error('Database connection failed');
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockRejectedValueOnce(dbError);
    const loggerSpy = jest.spyOn(Logger.prototype, 'error');

    await expect(
      useCase.execute(orderId, { status: OrderStatus.PAID }),
    ).rejects.toThrow(InternalServerErrorException);

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining(`Erro ao atualizar pedido ID=${orderId}`),
      dbError.stack,
    );
  });

  it('deve lançar InternalServerErrorException e logar mensagem padrão se o erro não for Error', async () => {
    mockManager.findOne.mockResolvedValueOnce({ ...baseOrder });
    mockManager.update.mockRejectedValueOnce('Falha desconhecida');
    const loggerSpy = jest.spyOn(Logger.prototype, 'error');

    await expect(
      useCase.execute(orderId, { status: OrderStatus.PAID }),
    ).rejects.toThrow(InternalServerErrorException);

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining(`Erro ao atualizar pedido ID=${orderId}`),
      'Sem stack trace disponível',
    );
  });
});
