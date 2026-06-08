import { Injectable } from '@nestjs/common';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { PaginatedResponse } from '@common/interfaces/paginated-response.interface';
import { OrdersRepository } from '@orders/repository/orders.repository';
import { OrderResponseDto } from '@orders/dto/order-response.dto';
import { OrderMapper } from '@orders/mappers/order.mapper';
import { UserRole } from '@common/enums/role.enum';
import { FindOptionsWhere } from 'typeorm';
import { Order } from '@orders/entities/order.entity';

@Injectable()
export class ListOrdersUseCase {
  constructor(private readonly ordersRepository: OrdersRepository) {}

  async execute(
    paginationDto: PaginationDto,
    userId: string,
    role: UserRole,
  ): Promise<PaginatedResponse<OrderResponseDto>> {
    const { page = 1, limit = 20 } = paginationDto;
    const skip = (page - 1) * limit;

    const whereOptions: FindOptionsWhere<Order> =
      role === UserRole.ADMIN ? {} : { userId };

    const [orders, total] = await this.ordersRepository.findPaginated(
      skip,
      limit,
      whereOptions,
    );

    return {
      data: OrderMapper.toResponseList(orders),
      meta: {
        totalItems: total,
        itemCount: orders.length,
        itemsPerPage: limit,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
    };
  }
}
