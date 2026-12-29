import { Injectable } from '@nestjs/common';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { PaginatedResponse } from '@common/interfaces/paginated-response.interface';
import { UsersRepository } from '@users/repository/users.repository';
import { UserResponseDto } from '@users/dto/user-response.dto';
import { UserMapper } from '@users/mappers/user.mapper';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UserRole } from '@common/enums/role.enum';
import { FindOptionsWhere } from 'typeorm';
import { User } from '@users/entities/user.entity';

@Injectable()
export class ListUsersUseCase {
  constructor(private readonly usersRepository: UsersRepository) {}

  async execute(
    paginationDto: PaginationDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedResponse<UserResponseDto>> {
    const { page = 1, limit = 20 } = paginationDto;
    const skip = (page - 1) * limit;

    const isAdmin = currentUser.role === UserRole.ADMIN;

    const whereOptions: FindOptionsWhere<User> = isAdmin
      ? {}
      : { role: UserRole.EVENT_CREATOR };

    const [users, total] = await this.usersRepository.findPaginated(
      skip,
      limit,
      whereOptions,
    );

    const data = isAdmin
      ? UserMapper.toResponseList(users)
      : users.map((user) =>
          UserMapper.toResponse(user, {
            includeEmail: user.id === currentUser.id,
          }),
        );

    return {
      data,
      meta: {
        totalItems: total,
        itemCount: users.length,
        itemsPerPage: limit,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
    };
  }
}
