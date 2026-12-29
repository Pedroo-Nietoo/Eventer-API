import { Test, TestingModule } from '@nestjs/testing';
import { OrdersController } from './orders.controller';
import { CreateOrderUseCase } from '@orders/use-cases/create-order.usecase';
import { FindOrderUseCase } from '@orders/use-cases/find-order.usecase';
import { ListOrdersUseCase } from '@orders/use-cases/list-orders.usecase';
import { UpdateOrderUseCase } from '@orders/use-cases/update-order.usecase';
import { DeleteOrderUseCase } from '@orders/use-cases/delete-order.usecase';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '@infra/stripe/ports/payment-gateway.port';
import { getQueueToken } from '@nestjs/bullmq';
import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@common/enums/role.enum';

describe('OrdersController', () => {
  let controller: OrdersController;
  let createOrderUseCase: CreateOrderUseCase;
  let findOrderUseCase: FindOrderUseCase;
  let listOrdersUseCase: ListOrdersUseCase;
  let updateOrderUseCase: UpdateOrderUseCase;
  let deleteOrderUseCase: DeleteOrderUseCase;
  let stripeService: PaymentGateway;
  let ordersQueue: any;

  const mockCreateOrderUseCase = { execute: jest.fn() };
  const mockFindOrderUseCase = { execute: jest.fn() };
  const mockListOrdersUseCase = { execute: jest.fn() };
  const mockUpdateOrderUseCase = { execute: jest.fn() };
  const mockDeleteOrderUseCase = { execute: jest.fn() };
  const mockStripeService = { constructEvent: jest.fn() };
  const mockOrdersQueue = { add: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        { provide: CreateOrderUseCase, useValue: mockCreateOrderUseCase },
        { provide: FindOrderUseCase, useValue: mockFindOrderUseCase },
        { provide: ListOrdersUseCase, useValue: mockListOrdersUseCase },
        { provide: UpdateOrderUseCase, useValue: mockUpdateOrderUseCase },
        { provide: DeleteOrderUseCase, useValue: mockDeleteOrderUseCase },
        { provide: PAYMENT_GATEWAY, useValue: mockStripeService },
        { provide: getQueueToken('orders-queue'), useValue: mockOrdersQueue },
      ],
    }).compile();

    controller = module.get<OrdersController>(OrdersController);
    createOrderUseCase = module.get<CreateOrderUseCase>(CreateOrderUseCase);
    findOrderUseCase = module.get<FindOrderUseCase>(FindOrderUseCase);
    listOrdersUseCase = module.get<ListOrdersUseCase>(ListOrdersUseCase);
    updateOrderUseCase = module.get<UpdateOrderUseCase>(UpdateOrderUseCase);
    deleteOrderUseCase = module.get<DeleteOrderUseCase>(DeleteOrderUseCase);
    stripeService = module.get<PaymentGateway>(PAYMENT_GATEWAY);
    ordersQueue = module.get(getQueueToken('orders-queue'));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createOrder', () => {
    it('deve chamar CreateOrderUseCase.execute com userId e DTO corretos', async () => {
      const dto: any = { ticketTypeId: 'type-1', quantity: 2 };
      const userId = 'user-uuid-123';
      const expectedResult: any = { orderId: 'order-1', checkoutUrl: 'url' };

      mockCreateOrderUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.createOrder(dto, userId);

      expect(createOrderUseCase.execute).toHaveBeenCalledWith(userId, dto);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('handleIncomingEvents (Webhook)', () => {
    const signature = 'stripe-sig-123';
    const req: any = { rawBody: Buffer.from('payload') };

    it('deve lançar BadRequestException se a assinatura estiver ausente', async () => {
      await expect(controller.handleIncomingEvents('', req)).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se o constructEvent falhar', async () => {
      mockStripeService.constructEvent.mockImplementation(() => {
        throw new Error('Assinatura inválida');
      });

      await expect(controller.handleIncomingEvents(signature, req)).rejects.toThrow(BadRequestException);
    });

    it('deve adicionar job na fila de complete-order com jobId idempotente se o evento for checkout.session.completed', async () => {
      const mockEvent: any = {
        id: 'evt_completed_123',
        type: 'checkout.session.completed',
        data: { object: { metadata: { orderId: 'order-123' } } },
      };

      mockStripeService.constructEvent.mockReturnValue(mockEvent);
      mockOrdersQueue.add.mockResolvedValue(undefined);

      const result = await controller.handleIncomingEvents(signature, req);

      expect(ordersQueue.add).toHaveBeenCalledWith(
        'complete-order-job',
        { orderId: 'order-123' },
        {
          jobId: 'stripe-evt_completed_123',
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );
      expect(result).toEqual({ received: true });
    });

    it('deve adicionar job na fila de expire-order com jobId idempotente se o evento for checkout.session.expired', async () => {
      const mockEvent: any = {
        id: 'evt_expired_456',
        type: 'checkout.session.expired',
        data: { object: { metadata: { orderId: 'order-expired-456' } } },
      };

      mockStripeService.constructEvent.mockReturnValue(mockEvent);
      mockOrdersQueue.add.mockResolvedValue(undefined);

      const result = await controller.handleIncomingEvents(signature, req);

      expect(ordersQueue.add).toHaveBeenCalledWith(
        'expire-order-job',
        { orderId: 'order-expired-456' },
        {
          jobId: 'stripe-evt_expired_456',
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );
      expect(result).toEqual({ received: true });
    });

    it('não deve adicionar job na fila se não houver orderId no metadata', async () => {
      const mockEvent: any = {
        type: 'checkout.session.completed',
        data: { object: { metadata: {} } },
      };

      mockStripeService.constructEvent.mockReturnValue(mockEvent);

      const result = await controller.handleIncomingEvents(signature, req);

      expect(ordersQueue.add).not.toHaveBeenCalled();
      expect(result).toEqual({ received: true });
    });
  });

  describe('findAll', () => {
    it('deve chamar ListOrdersUseCase.execute com paginação, userId e role corretos', async () => {
      const paginationDto: any = { page: 1, limit: 10 };
      const userId = 'user-uuid-123';
      const role = UserRole.USER;
      const expectedResult: any = { data: [], meta: {} };

      mockListOrdersUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findAll(paginationDto, userId, role);

      expect(listOrdersUseCase.execute).toHaveBeenCalledWith(paginationDto, userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findOne', () => {
    it('deve chamar FindOrderUseCase.execute com ID, userId e role corretos', async () => {
      const id = 'order-uuid-123';
      const userId = 'user-uuid-123';
      const role = UserRole.USER;
      const expectedResult: any = { id, status: 'PENDING' };

      mockFindOrderUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findOne(id, userId, role);

      expect(findOrderUseCase.execute).toHaveBeenCalledWith(id, userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('update', () => {
    it('deve chamar UpdateOrderUseCase.execute com o ID e DTO corretos', async () => {
      const id = 'order-uuid-123';
      const dto: any = { status: 'CANCELLED' };
      const expectedResult: any = { id, status: 'CANCELLED' };

      mockUpdateOrderUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.update(id, dto);

      expect(updateOrderUseCase.execute).toHaveBeenCalledWith(id, dto);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('remove', () => {
    it('deve chamar DeleteOrderUseCase.execute com o ID correto', async () => {
      const id = 'order-uuid-123';

      mockDeleteOrderUseCase.execute.mockResolvedValue(undefined);

      const result = await controller.remove(id);

      expect(deleteOrderUseCase.execute).toHaveBeenCalledWith(id);
      expect(result).toBeUndefined();
    });
  });
});