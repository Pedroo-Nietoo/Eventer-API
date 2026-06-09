import { Test, TestingModule } from '@nestjs/testing';
import { CompleteOrderUseCase } from './complete-order.usecase';
import { OrdersRepository } from '@orders/repository/orders.repository';
import { CreateTicketUseCase } from '@tickets/use-cases/create-ticket.usecase';
import { DataSource } from 'typeorm';
import { OrderStatus } from '@common/enums/order-status.enum';
import { Logger } from '@nestjs/common';
import { Order } from '@orders/entities/order.entity';

describe('CompleteOrderUseCase', () => {
 let useCase: CompleteOrderUseCase;
 let ordersRepository: OrdersRepository;
 let createTicketUseCase: CreateTicketUseCase;
 let dataSource: DataSource;
 let loggerErrorSpy: jest.SpyInstance;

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

 const mockOrdersRepository = {
  findById: jest.fn(),
 };

 const mockCreateTicketUseCase = {
  execute: jest.fn(),
 };

 const mockDataSource = {
  createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    CompleteOrderUseCase,
    { provide: OrdersRepository, useValue: mockOrdersRepository },
    { provide: DataSource, useValue: mockDataSource },
    { provide: CreateTicketUseCase, useValue: mockCreateTicketUseCase },
   ],
  }).compile();

  useCase = module.get<CompleteOrderUseCase>(CompleteOrderUseCase);
  ordersRepository = module.get<OrdersRepository>(OrdersRepository);
  createTicketUseCase = module.get<CreateTicketUseCase>(CreateTicketUseCase);
  dataSource = module.get<DataSource>(DataSource);

  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => { });
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => { });
  loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('execute', () => {
  const orderId = 'order-1';
  const mockOrder = {
   id: orderId,
   status: OrderStatus.PENDING,
   ticketTypeId: 'type-1',
   userId: 'user-1',
   quantity: 2,
   attendeeNames: ['João Silva', 'Maria Souza'],
  };

  it('deve atualizar o pedido na transação e emitir ingressos com sucesso', async () => {
   mockOrdersRepository.findById.mockResolvedValueOnce(mockOrder);
   mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
   mockQueryRunner.manager.findOne.mockResolvedValueOnce({
    event: { id: 'event-1' },
   });

   await useCase.execute(orderId);

   expect(mockDataSource.createQueryRunner).toHaveBeenCalled();
   expect(mockQueryRunner.startTransaction).toHaveBeenCalled();
   expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
    Order,
    { id: orderId },
    { status: OrderStatus.PAID }
   );
   expect(mockCreateTicketUseCase.execute).toHaveBeenCalledWith(
    { ticketTypeId: 'type-1', eventId: 'event-1' },
    'user-1',
    2,
    ['João Silva', 'Maria Souza']
   );
   expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
   expect(mockQueryRunner.release).toHaveBeenCalled();
  });

  it('deve realizar rollback e relançar erro se update falhar dentro da transação', async () => {
   mockOrdersRepository.findById.mockResolvedValueOnce(mockOrder);
   const dbError = new Error('Falha de banco');
   mockQueryRunner.manager.update.mockRejectedValueOnce(dbError);

   await expect(useCase.execute(orderId)).rejects.toThrow(dbError);

   expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
   expect(mockQueryRunner.release).toHaveBeenCalled();
   expect(loggerErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining(`Erro crítico ao processar pedido ${orderId}. Transação revertida:`),
    dbError,
   );
  });

  it('deve realizar rollback se lote de ingressos não for encontrado', async () => {
   mockOrdersRepository.findById.mockResolvedValueOnce(mockOrder);
   mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
   mockQueryRunner.manager.findOne.mockResolvedValueOnce(null);

   await expect(useCase.execute(orderId)).rejects.toThrow('Lote de ingressos não encontrado.');

   expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
   expect(mockQueryRunner.release).toHaveBeenCalled();
  });

  it('deve realizar rollback se a emissão do ticket falhar', async () => {
   mockOrdersRepository.findById.mockResolvedValueOnce(mockOrder);
   mockQueryRunner.manager.update.mockResolvedValueOnce({ affected: 1 });
   mockQueryRunner.manager.findOne.mockResolvedValueOnce({ event: { id: 'evt-1' } });

   const catastrophicError = new Error('Erro na emissão');
   mockCreateTicketUseCase.execute.mockRejectedValue(catastrophicError);

   await expect(useCase.execute(orderId)).rejects.toThrow(catastrophicError);

   expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
   expect(mockQueryRunner.release).toHaveBeenCalled();
  });

  it('deve ignorar o pedido se ele não existir ou não estiver PENDING', async () => {
   mockOrdersRepository.findById.mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.PAID });
   const warnSpy = jest.spyOn(Logger.prototype, 'warn');

   await useCase.execute(orderId);

   expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ignorado'));
   expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
  });
 });
});