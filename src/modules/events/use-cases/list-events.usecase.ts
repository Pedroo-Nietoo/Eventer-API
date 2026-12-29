import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { PaginatedResponse } from '@common/interfaces/paginated-response.interface';
import { EventsRepository } from '@events/repository/events.repository';
import { EventResponseDto } from '@events/dto/event-response.dto';
import { EventMapper } from '@events/mappers/event.mapper';
import { CacheService } from '@infra/redis/services/cache.service';

@Injectable()
export class ListEventsUseCase {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
  ) {}

  async execute(
    paginationDto: PaginationDto,
  ): Promise<PaginatedResponse<EventResponseDto>> {
    const { page = 1, limit = 20, q } = paginationDto;

    const searchKey = q ? q.trim().toLowerCase() : 'all';
    const cacheKey = `events:list:${page}:${limit}:q:${searchKey}`;

    const cachedData =
      await this.cacheService.get<PaginatedResponse<EventResponseDto>>(
        cacheKey,
      );

    if (cachedData) {
      return cachedData;
    }

    const skip = (page - 1) * limit;

    const [events, total] = await Promise.all([
      this.eventsRepository.findAll(skip, limit, q),
      this.eventsRepository.count(q),
    ]);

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

    const defaultTtl = this.configService.get<number>('CACHE_TTL', 300);
    const searchTtl = 60;
    const ttl = q ? searchTtl : defaultTtl;

    await this.cacheService.set(cacheKey, response, ttl);

    return response;
  }
}
