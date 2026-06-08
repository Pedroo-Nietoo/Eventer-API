import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';

import { BaseRepository } from '@common/repository/base.repository';
import { User } from '@users/entities/user.entity';

@Injectable()
export class UsersRepository extends BaseRepository<User> {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {
    super(usersRepo);
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .getOne();
  }

  async findPaginated(
    skip: number,
    take: number,
    whereOptions?: FindOptionsWhere<User>,
  ): Promise<[User[], number]> {
    return this.usersRepo.findAndCount({
      where: whereOptions,
      skip,
      take,
      order: {
        createdAt: 'DESC',
      },
    });
  }
}
