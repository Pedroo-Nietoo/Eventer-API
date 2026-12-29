import { Test, TestingModule } from '@nestjs/testing';
import { CreateOrderUseCase } from './create-order.usecase';
import { OrdersRepository } from '@orders/repository/orders.repository';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '@infra/stripe/ports/payment-gateway.port';
import { DataSource, EntityManager } from 'typeorm';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Logger, NotFoundException, InternalServerErrorException, BadRequestException } from '@nestjs/common';

describe('CreateOrderUseCase', () => {
 let useCase: CreateOrderUseCase;
 let ordersRepository: OrdersRepository;
 let ticketTypesRepository: TicketTypesRepository;
 let stripeService: PaymentGateway;
 let dataSource: DataSource;

 const mockManager = {} as EntityManager;

 const mockOrdersRepository = {
  createOrder: jest.fn(),
  updateStripeData: jest.fn(),
  updateStatus: jest.fn(),
 };

 const mockTicketTypesRepository = {
  findByIdWithEvent: jest.fn(),
  decrementStock: jest.fn(),
  incrementStock: jest.fn(),
 };

 const mockStripeService = {
  createCheckoutSession: jest.fn(),
  expireCheckoutSession: jest.fn(),
 };

 const mockDataSource = {
  transaction: jest.fn().mockImplementation(async (cb) => cb(mockManager)),
  manager: mockManager,
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    CreateOrderUseCase,
    { provide: OrdersRepository, useValue: mockOrdersRepository },
    { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
    { provide: PAYMENT_GATEWAY, useValue: mockStripeService },
    { provide: DataSource, useValue: mockDataSource },
   ],
  }).compile();

  useCase = module.get<CreateOrderUseCase>(CreateOrderUseCase);
  ordersRepository = module.get<OrdersRepository>(OrdersRepository);
  ticketTypesRepository = module.get<TicketTypesRepository>(TicketTypesRepository);
  stripeService = module.get<PaymentGateway>(PAYMENT_GATEWAY);
  dataSource = module.get<DataSource>(DataSource);

  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('execute', () => {
  const userId = 'user-123';
  const dto = { ticketTypeId: 'ticket-1', quantity: 2, attendees: ['João Silva', 'Maria Souza'] };
  const mockTicketType = {
   id: 'ticket-1',
   name: 'VIP',
   description: 'Acesso exclusivo',
   price: 150,
   availableQuantity: 10,
   event: {
    title: 'Dev Conference',
    coverImageUrl: 'https://image.com/img.png'
   }
  };

  it('deve criar um pedido e retornar a URL de checkout com detalhes do evento para o Stripe', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(mockTicketType);
   mockOrdersRepository.createOrder.mockResolvedValueOnce({ id: 'order-1' });
   mockStripeService.createCheckoutSession.mockResolvedValueOnce({
    id: 'sess_1',
    url: 'https://stripe.com/pay',
   });

   const result = await useCase.execute(userId, dto);

   expect(mockTicketTypesRepository.decrementStock).toHaveBeenCalledWith(
    dto.ticketTypeId,
    2,
    mockManager,
   );

   expect(mockOrdersRepository.createOrder).toHaveBeenCalledWith(
    {
     userId,
     ticketTypeId: dto.ticketTypeId,
     quantity: 2,
     attendeeNames: ['JOÃO SILVA', 'MARIA SOUZA'],
     unitPrice: 150,
     totalPrice: 300,
     status: OrderStatus.PENDING,
    },
    mockManager,
   );

   expect(mockStripeService.createCheckoutSession).toHaveBeenCalledWith({
    orderId: 'order-1',
    ticketName: 'VIP',
    ticketDescription: 'Acesso exclusivo',
    unitPrice: 150,
    quantity: 2,
    eventTitle: 'Dev Conference',
    coverImageUrl: 'https://image.com/img.png',
   });

   expect(mockOrdersRepository.updateStripeData).toHaveBeenCalledWith(
    'order-1',
    'sess_1',
    'https://stripe.com/pay',
    mockDataSource.manager,
   );

   expect(result).toEqual({
    orderId: 'order-1',
    checkoutUrl: 'https://stripe.com/pay',
   });
  });

  it('deve lançar BadRequestException se a quantidade for diferente do número de participantes', async () => {
   const invalidDto = { ticketTypeId: 'ticket-1', quantity: 1, attendees: ['João Silva', 'Maria Souza'] };

   await expect(useCase.execute(userId, invalidDto)).rejects.toThrow(BadRequestException);
   expect(mockTicketTypesRepository.findByIdWithEvent).not.toHaveBeenCalled();
  });

  it('deve lançar NotFoundException se o lote de ingressos não existir', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(null);

   await expect(useCase.execute(userId, dto)).rejects.toThrow(NotFoundException);
   expect(mockDataSource.transaction).not.toHaveBeenCalled();
  });

  it('deve lançar BadRequestException se a quantidade solicitada for maior que o estoque', async () => {
   const lowStockType = { ...mockTicketType, availableQuantity: 1 };
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(lowStockType);

   await expect(useCase.execute(userId, dto)).rejects.toThrow(BadRequestException);
   expect(mockDataSource.transaction).not.toHaveBeenCalled();
  });

  it('deve propagar erro se a criação do pedido falhar dentro da transação', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(mockTicketType);

   const dbError = new Error('Database Insert Failed');
   mockOrdersRepository.createOrder.mockRejectedValueOnce(dbError);

   await expect(useCase.execute(userId, dto)).rejects.toThrow(dbError);
   expect(mockStripeService.createCheckoutSession).not.toHaveBeenCalled();
  });

  it('deve executar a compensação em transação e lançar InternalServerErrorException se o Stripe falhar', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(mockTicketType);
   mockOrdersRepository.createOrder.mockResolvedValueOnce({ id: 'order-1' });

   const stripeError = new Error('Stripe integration failed');
   mockStripeService.createCheckoutSession.mockRejectedValueOnce(stripeError);

   const errorSpy = jest.spyOn(Logger.prototype, 'error');

   await expect(useCase.execute(userId, dto)).rejects.toThrow(InternalServerErrorException);

   expect(errorSpy).toHaveBeenCalledWith('Erro no Stripe. Iniciando compensação...', stripeError);
   expect(mockStripeService.expireCheckoutSession).not.toHaveBeenCalled();
   expect(mockDataSource.transaction).toHaveBeenCalledTimes(2);

   expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
    dto.ticketTypeId,
    2,
    mockManager,
   );

   expect(mockOrdersRepository.updateStatus).toHaveBeenCalledWith(
    'order-1',
    OrderStatus.FAILED,
    mockManager,
   );
  });

  it('deve tentar expirar a sessão no Stripe e compensar em transação se updateStripeData falhar', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(mockTicketType);
   mockOrdersRepository.createOrder.mockResolvedValueOnce({ id: 'order-1' });
   mockStripeService.createCheckoutSession.mockResolvedValueOnce({
    id: 'sess_created',
    url: 'https://stripe.com/pay',
   });
   mockOrdersRepository.updateStripeData.mockRejectedValueOnce(
    new Error('DB update failed'),
   );
   mockStripeService.expireCheckoutSession.mockResolvedValueOnce(undefined);

   await expect(useCase.execute(userId, dto)).rejects.toThrow(InternalServerErrorException);

   expect(mockStripeService.expireCheckoutSession).toHaveBeenCalledWith('sess_created');
   expect(mockDataSource.transaction).toHaveBeenCalledTimes(2);
   expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
    dto.ticketTypeId,
    2,
    mockManager,
   );
   expect(mockOrdersRepository.updateStatus).toHaveBeenCalledWith(
    'order-1',
    OrderStatus.FAILED,
    mockManager,
   );
  });

  it('deve logar warning e continuar a compensação se expireCheckoutSession falhar após erro em updateStripeData', async () => {
   mockTicketTypesRepository.findByIdWithEvent.mockResolvedValueOnce(mockTicketType);
   mockOrdersRepository.createOrder.mockResolvedValueOnce({ id: 'order-1' });
   mockStripeService.createCheckoutSession.mockResolvedValueOnce({
    id: 'sess_created',
    url: 'https://stripe.com/pay',
   });
   mockOrdersRepository.updateStripeData.mockRejectedValueOnce(
    new Error('DB update failed'),
   );
   mockStripeService.expireCheckoutSession.mockRejectedValueOnce(
    new Error('Stripe expire error'),
   );
   const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

   await expect(useCase.execute(userId, dto)).rejects.toThrow(InternalServerErrorException);

   expect(warnSpy).toHaveBeenCalledWith(
    'Não foi possível expirar a sessão Stripe sess_created do pedido order-1. Motivo: Stripe expire error',
   );
   expect(mockTicketTypesRepository.incrementStock).toHaveBeenCalledWith(
    dto.ticketTypeId,
    2,
    mockManager,
   );
   expect(mockOrdersRepository.updateStatus).toHaveBeenCalledWith(
    'order-1',
    OrderStatus.FAILED,
    mockManager,
   );
  });
 });
});