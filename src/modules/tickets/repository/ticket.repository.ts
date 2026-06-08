import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { BaseRepository } from '@common/repository/base.repository';
import { Ticket } from '@tickets/entities/ticket.entity';

@Injectable()
export class TicketsRepository extends BaseRepository<Ticket> {
  constructor(
    @InjectRepository(Ticket)
    private readonly ticketsRepo: Repository<Ticket>,
  ) {
    super(ticketsRepo);
  }

  async findByIdWithRelations(id: string): Promise<Ticket | null> {
    return this.ticketsRepo.findOne({
      where: { id },
      relations: {
        user: true,
        ticketType: {
          event: true,
        },
      },
    });
  }

  async findAllWithRelations(
    skip: number,
    take: number,
    whereOptions?: FindOptionsWhere<Ticket>,
  ): Promise<[Ticket[], number]> {
    return this.ticketsRepo.findAndCount({
      where: whereOptions,
      relations: {
        user: true,
        ticketType: {
          event: true,
        },
      },
      skip,
      take,
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findByQrCodeWithRelations(qrCode: string): Promise<Ticket | null> {
    return this.ticketsRepo.findOne({
      where: { qrCode },
      relations: {
        user: true,
        ticketType: {
          event: true,
        },
      },
    });
  }
}
