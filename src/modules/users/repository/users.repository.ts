import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  FindOptionsWhere,
  Between,
  LessThan,
  Like,
  Not,
} from 'typeorm';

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
      .addSelect('user.deletedAt')
      .where('user.email = :email', { email })
      .withDeleted()
      .getOne();
  }

  async findByEmailWithDeleted(email: string): Promise<User | null> {
    return this.usersRepo.findOne({
      where: { email },
      withDeleted: true,
    });
  }

  async findByIdWithDeleted(id: string): Promise<User | null> {
    return this.usersRepo.findOne({
      where: { id },
      withDeleted: true,
    });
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

  async findPendingDeletionWarning(
    startDate: Date,
    endDate: Date,
  ): Promise<User[]> {
    return this.usersRepo.find({
      where: { deletedAt: Between(startDate, endDate) },
      withDeleted: true,
    });
  }

  async findExpiredForHardDelete(maxDate: Date): Promise<User[]> {
    return this.usersRepo.find({
      where: {
        deletedAt: LessThan(maxDate),
        email: Not(Like('%@anonymized.local')),
      },
      withDeleted: true,
    });
  }

  async hasRelatedRecords(id: string): Promise<boolean> {
    const result: Array<{ has_relations: boolean }> =
      await this.usersRepo.query(
        `SELECT (
          EXISTS (SELECT 1 FROM "orders" WHERE "user_id" = $1)
          OR EXISTS (SELECT 1 FROM "tickets" WHERE "user_id" = $1)
          OR EXISTS (SELECT 1 FROM "events" WHERE "organizer_id" = $1)
        ) AS "has_relations"`,
        [id],
      );
    return Boolean(result[0]?.has_relations);
  }

  async anonymizeUser(
    id: string,
    data: { username: string; email: string; password: string },
  ): Promise<void> {
    await this.usersRepo.update(
      { id },
      {
        username: data.username,
        email: data.email,
        profilePicture: () => 'NULL',
        password: data.password,
      },
    );
  }

  async restoreAccount(id: string): Promise<void> {
    await this.usersRepo.restore(id);
  }

  async hardDelete(id: string): Promise<void> {
    await this.usersRepo.delete(id);
  }
}
