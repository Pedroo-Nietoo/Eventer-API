import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { DataSource, LessThan } from 'typeorm';
import { OrderExpirationService } from './order-expiration.service';
import { TicketTypesRepository } from '@ticket-types/repository/ticket-type.repository';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '@infra/stripe/ports/payment-gateway.port';
import { OrderStatus } from '@common/enums/order-status.enum';

describe('OrderExpirationService', () => {
 let service: OrderExpirationService;
 let dataSource: DataSource;
 let ticketTypesRepository: TicketTypesRepository;
 let stripeService: PaymentGateway;
 let loggerErrorSpy: jest.SpyInstance;
 let loggerLogSpy: jest.SpyInstance;
 let loggerWarnSpy: jest.SpyInstance;

 const mockEntityManager = {
  update: jest.fn(),
 };

 const mockOrderRepository = {
  find: jest.fn(),
 };

 const mockDataSource = {
  getRepository: jest.fn().mockReturnValue(mockOrderRepository),
  transaction: jest.fn().mockImplementation(async (cb) => cb(mockEntityManager)),
 };

 const mockTicketTypesRepository = {
  incrementStock: jest.fn(),
 };

 const mockStripeService = {
  expireCheckoutSession: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    OrderExpirationService,
    { provide: DataSource, useValue: mockDataSource },
    { provide: TicketTypesRepository, useValue: mockTicketTypesRepository },
    { provide: PAYMENT_GATEWAY, useValue: mockStripeService },
   ],
  }).compile();

  service = module.get<OrderExpirationService>(OrderExpirationService);
  dataSource = module.get<DataSource>(DataSource);
  ticketTypesRepository = module.get<TicketTypesRepository>(TicketTypesRepository);
  stripeService = module.get<PaymentGateway>(PAYMENT_GATEWAY);

  loggerLogSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => { });
  loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => { });
  loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('Instanciação', () => {
  it('deve estar definido via injeção do Nest', () => {
   expect(service).toBeDefined();
  });
 });

 describe('execute', () => {
  beforeAll(() => {
   jest.useFakeTimers();
   jest.setSystemTime(new Date('2026-04-08T12:00:00Z'));
  });

  afterAll(() => {
   jest.useRealTimers();
  });

  it('deve buscar pedidos pendentes criados há mais de 15 minutos', async () => {
   mockOrderRepository.find.mockResolvedValueOnce([]);

   await service.execute();

   const expectedLimit = new Date('2026-04-08T11:45:00Z');

   expect(mockOrderRepository.find).toHaveBeenCalledWith({
    where: { status: OrderStatus.PENDING, createdAt: LessThan(expectedLimit) },
    take: 50,
   });
  });

  it('deve atualizar o pedido para EXPIRED, devolver estoque e expirar no Stripe fora da transação', async () => {
   const mockOrders = [{ id: 'order-1', ticketTypeId: 'type-1', quantity: 2, stripeSessionId: 'cs_123' }];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);
   mockEntityManager.update.mockResolvedValueOnce({ affected: 1 });
   const callOrder: string[] = [];
   mockStripeService.expireCheckoutSession.mockImplementationOnce(async () => {
    callOrder.push('stripe');
   });
   mockDataSource.transaction.mockImplementationOnce(async (cb) => {
    callOrder.push('tx-start');
    const result = await cb(mockEntityManager);
    callOrder.push('tx-end');
    return result;
   });

   await service.execute();

   expect(callOrder).toEqual(['stripe', 'tx-start', 'tx-end']);
   expect(mockDataSource.transaction).toHaveBeenCalledTimes(1);
   expect(mockEntityManager.update).toHaveBeenCalledWith(
    expect.any(Function),
    { id: 'order-1', status: OrderStatus.PENDING },
    { status: OrderStatus.EXPIRED }
   );
   expect(ticketTypesRepository.incrementStock).toHaveBeenCalledWith('type-1', 2, mockEntityManager);
   expect(stripeService.expireCheckoutSession).toHaveBeenCalledWith('cs_123');
   expect(loggerLogSpy).toHaveBeenCalledWith('Sessão Stripe cs_123 cancelada com sucesso.');
  });

  it('não deve expirar nem devolver estoque se a sessão no Stripe já estiver paga/completa', async () => {
   const mockOrders = [{ id: 'order-paid', ticketTypeId: 'type-1', quantity: 2, stripeSessionId: 'cs_paid' }];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);
   mockStripeService.expireCheckoutSession.mockRejectedValueOnce(
    new Error('This session is already complete and cannot be expired.'),
   );

   await service.execute();

   expect(mockDataSource.transaction).not.toHaveBeenCalled();
   expect(ticketTypesRepository.incrementStock).not.toHaveBeenCalled();
   expect(loggerWarnSpy).toHaveBeenCalledWith(
    'Sessão Stripe cs_paid do pedido order-paid já está paga/completa. Mantendo pedido como PENDING para reconciliação pelo webhook.',
   );
  });

  it('deve processar o banco mesmo se a expiração no Stripe falhar por motivo não pago e logar warning', async () => {
   const mockOrders = [{ id: 'order-fail-stripe', ticketTypeId: 'type-1', quantity: 1, stripeSessionId: 'cs_456' }];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);
   mockEntityManager.update.mockResolvedValueOnce({ affected: 1 });

   const stripeError = new Error('This session cannot be expired.');
   mockStripeService.expireCheckoutSession.mockRejectedValueOnce(stripeError);

   await service.execute();

   expect(ticketTypesRepository.incrementStock).toHaveBeenCalled();
   expect(loggerWarnSpy).toHaveBeenCalledWith(
    `Não foi possível cancelar sessão no Stripe para o pedido order-fail-stripe. Motivo: ${stripeError.message}`
   );
  });

  it('não deve chamar a expiração do Stripe se a ordem não possuir stripeSessionId', async () => {
   const mockOrders = [{ id: 'order-no-stripe', ticketTypeId: 'type-1', quantity: 1, stripeSessionId: null }];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);
   mockEntityManager.update.mockResolvedValueOnce({ affected: 1 });

   await service.execute();

   expect(ticketTypesRepository.incrementStock).toHaveBeenCalled();
   expect(stripeService.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('não deve devolver o estoque se o update não afetar nenhuma linha (concorrência)', async () => {
   const mockOrders = [{ id: 'order-concorrencia', ticketTypeId: 'type-1', quantity: 2 }];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);
   mockEntityManager.update.mockResolvedValueOnce({ affected: 0 });

   await service.execute();

   expect(ticketTypesRepository.incrementStock).not.toHaveBeenCalled();
   expect(stripeService.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('deve continuar o processamento mesmo se um pedido falhar no banco (Resiliência)', async () => {
   const mockOrders = [
    { id: 'order-fail', ticketTypeId: 'type-1', quantity: 1 },
    { id: 'order-success', ticketTypeId: 'type-2', quantity: 2 },
   ];
   mockOrderRepository.find.mockResolvedValueOnce(mockOrders);

   const dbError = new Error('Erro na transação');
   mockDataSource.transaction
    .mockRejectedValueOnce(dbError)
    .mockImplementationOnce(async (cb) => cb(mockEntityManager));

   mockEntityManager.update.mockResolvedValueOnce({ affected: 1 });

   await service.execute();

   expect(loggerErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining('Falha ao processar expiração do pedido order-fail:'),
    dbError
   );

   expect(mockDataSource.transaction).toHaveBeenCalledTimes(2);
   expect(ticketTypesRepository.incrementStock).toHaveBeenCalledTimes(1);
  });
 });
});