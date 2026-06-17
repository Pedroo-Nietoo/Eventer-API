import { BaseRepository } from '@common/repository/base.repository';
import { Event } from '@events/entities/event.entity';
import { EventMapper, NearbyEventRaw } from '@events/mappers/event.mapper';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';

@Injectable()
export class EventsRepository extends BaseRepository<Event> {
  constructor(
    @InjectRepository(Event)
    private readonly eventsRepo: Repository<Event>,
  ) {
    super(eventsRepo);
  }

  async findAll(
    skip = 0,
    take = 20,
    searchOrWhere?:
      | string
      | FindOptionsWhere<Event>
      | FindOptionsWhere<Event>[],
  ): Promise<Event[]> {
    const where =
      typeof searchOrWhere === 'string'
        ? this.buildSearchWhere(searchOrWhere)
        : searchOrWhere;

    return super.findAll(skip, take, where);
  }

  async count(
    searchOrWhere?:
      | string
      | FindOptionsWhere<Event>
      | FindOptionsWhere<Event>[],
  ): Promise<number> {
    const where =
      typeof searchOrWhere === 'string'
        ? this.buildSearchWhere(searchOrWhere)
        : searchOrWhere;

    return super.count(where);
  }

  private buildSearchWhere(q?: string) {
    if (!q) return undefined;
    return [
      { title: ILike(`%${q}%`) },
      { description: ILike(`%${q}%`) },
      { locationName: ILike(`%${q}%`) },
    ];
  }

  async findNearby(lat: number, lng: number, radius: number, limit = 50) {
    const point = `ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography`;

    const rawResults = await this.eventsRepo
      .createQueryBuilder('event')
      .select([
        'event.id AS id',
        'event.organizer_id AS "organizerId"',
        'event.slug AS slug',
        'event.title AS title',
        'event.description AS description',
        'event.coverImageUrl AS "coverImageUrl"',
        'event.isAgeRestricted AS "isAgeRestricted"',
        'event.requiresDocument AS "requiresDocument"',
        'event.eventStartDate AS "eventStartDate"',
        'event.eventEndDate AS "eventEndDate"',
        'event.locationName AS "locationName"',
        'event.address AS address',
        'event.createdAt AS "createdAt"',
      ])
      .addSelect(`ST_Distance(event.location, ${point})`, 'distance')
      .addSelect('ST_X(event.location::geometry)', 'longitude')
      .addSelect('ST_Y(event.location::geometry)', 'latitude')
      .where(`ST_DWithin(event.location, ${point}, :radius)`, {
        lat,
        lng,
        radius,
      })
      .orderBy('distance', 'ASC')
      .limit(limit)
      .getRawMany<NearbyEventRaw>();

    return rawResults.map((raw) => EventMapper.fromNearbyRaw(raw));
  }

  async findBySlug(slug: string): Promise<Event | null> {
    return this.eventsRepo.findOne({ where: { slug } });
  }

  async findByOrganizer(
    organizerId: string,
    skip: number,
    limit: number,
  ): Promise<[Event[], number]> {
    return this.eventsRepo.findAndCount({
      where: { organizerId },
      order: { eventStartDate: 'ASC' },
      skip,
      take: limit,
    });
  }
}
