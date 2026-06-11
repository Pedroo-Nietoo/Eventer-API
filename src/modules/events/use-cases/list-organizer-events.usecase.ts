import { PaginationDto } from '@common/dtos/pagination.dto';
import { PaginatedResponse } from '@common/interfaces/paginated-response.interface';
import { EventResponseDto } from '@events/dto/event-response.dto';
import { EventMapper } from '@events/mappers/event.mapper';
import { EventsRepository } from '@events/repository/events.repository';
import { CacheService } from '@infra/redis/services/cache.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersRepository } from '@users/repository/users.repository';

@Injectable()
export class ListOrganizerEventsUseCase {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
  ) { }

  async execute(
    organizerId: string,
    paginationDto: PaginationDto,
  ): Promise<PaginatedResponse<EventResponseDto>> {
    const organizer = await this.usersRepository.findById(organizerId);

    if (!organizer) {
      throw new NotFoundException('Organizador não encontrado.');
    }

    const { page = 1, limit = 20 } = paginationDto;
    const cacheKey = `events:organizer:${organizerId}:${page}:${limit}`;

    const cachedData =
      await this.cacheService.get<PaginatedResponse<EventResponseDto>>(
        cacheKey,
      );
    if (cachedData) return cachedData;

    const skip = (page - 1) * limit;
    const [events, total] = await this.eventsRepository.findByOrganizer(
      organizerId,
      skip,
      limit,
    );

    const response = {
      data: EventMapper.toResponseList(events),
      meta: {
        totalItems: total,
        itemCount: events.length,
        itemsPerPage: limit,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
    };

    const ttl = this.configService.get<number>('CACHE_TTL', 300);
    await this.cacheService.set(cacheKey, response, ttl);

    return response;
  }
}