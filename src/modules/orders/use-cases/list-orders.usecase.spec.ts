import { Test, TestingModule } from '@nestjs/testing';
import { ListOrdersUseCase } from './list-orders.usecase';
import { OrdersRepository } from '@orders/repository/orders.repository';
import { OrderMapper } from '@orders/mappers/order.mapper';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { UserRole } from '@common/enums/role.enum';

describe('ListOrdersUseCase', () => {
 let useCase: ListOrdersUseCase;
 let ordersRepository: OrdersRepository;

 const mockOrdersRepository = {
  findPaginated: jest.fn(),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    ListOrdersUseCase,
    {
     provide: OrdersRepository,
     useValue: mockOrdersRepository,
    },
   ],
  }).compile();

  useCase = module.get<ListOrdersUseCase>(ListOrdersUseCase);
  ordersRepository = module.get<OrdersRepository>(OrdersRepository);
 });

 afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
 });

 it('deve estar definido', () => {
  expect(useCase).toBeDefined();
 });

 describe('execute', () => {
  const mockOrders = [
   { id: 'order-1', totalPrice: 100 },
   { id: 'order-2', totalPrice: 200 },
  ];

  const mockMappedOrders = [
   { id: 'order-1', totalPrice: 100 },
   { id: 'order-2', totalPrice: 200 },
  ];

  const userId = 'user-123';

  it('deve retornar pedidos paginados sem filtro se for ADMIN', async () => {
   const paginationDto: PaginationDto = { page: 2, limit: 10 };
   const totalInDb = 25;

   mockOrdersRepository.findPaginated.mockResolvedValueOnce([mockOrders, totalInDb]);
   const mapperSpy = jest.spyOn(OrderMapper, 'toResponseList').mockReturnValueOnce(mockMappedOrders as any);

   const result = await useCase.execute(paginationDto, userId, UserRole.ADMIN);

   expect(mockOrdersRepository.findPaginated).toHaveBeenCalledWith(10, 10, {});
   expect(mapperSpy).toHaveBeenCalledWith(mockOrders);

   expect(result.data).toEqual(mockMappedOrders);
   expect(result.meta).toEqual({
    totalItems: 25,
    itemCount: 2,
    itemsPerPage: 10,
    totalPages: 3,
    currentPage: 2,
   });
  });

  it('deve retornar pedidos paginados filtrados pelo userId se for USER', async () => {
   const paginationDto: PaginationDto = { page: 1, limit: 15 };

   mockOrdersRepository.findPaginated.mockResolvedValueOnce([mockOrders, 2]);
   jest.spyOn(OrderMapper, 'toResponseList').mockReturnValueOnce(mockMappedOrders as any);

   await useCase.execute(paginationDto, userId, UserRole.USER);

   expect(mockOrdersRepository.findPaginated).toHaveBeenCalledWith(0, 15, { userId });
  });

  it('deve usar valores padrão (page 1, limit 20) se o DTO for vazio', async () => {
   const paginationDto: PaginationDto = {};
   mockOrdersRepository.findPaginated.mockResolvedValueOnce([[], 0]);

   await useCase.execute(paginationDto, userId, UserRole.USER);

   expect(mockOrdersRepository.findPaginated).toHaveBeenCalledWith(0, 20, { userId });
  });

  it('deve lidar com lista vazia corretamente', async () => {
   mockOrdersRepository.findPaginated.mockResolvedValueOnce([[], 0]);

   const result = await useCase.execute({ page: 1, limit: 10 }, userId, UserRole.ADMIN);

   expect(result.data).toEqual([]);
   expect(result.meta.totalPages).toBe(0);
   expect(result.meta.totalItems).toBe(0);
  });

  it('deve propagar erros caso a busca no repositório falhe', async () => {
   const dbError = new Error('Database connection failed');
   mockOrdersRepository.findPaginated.mockRejectedValueOnce(dbError);

   await expect(useCase.execute({ page: 1, limit: 10 }, userId, UserRole.USER)).rejects.toThrow(dbError);
  });
 });
});