import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { EventsRepository } from './events.repository';
import { Event } from '@events/entities/event.entity';
import { EventMapper } from '@events/mappers/event.mapper';

jest.mock('@events/mappers/event.mapper', () => ({
 EventMapper: {
  fromNearbyRaw: jest.fn(),
 },
}));

describe('EventsRepository', () => {
 let repository: EventsRepository;
 let typeormRepo: Repository<Event>;

 const mockQueryBuilder = {
  select: jest.fn().mockReturnThis(),
  addSelect: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  orderBy: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  getRawMany: jest.fn(),
 };

 const mockTypeORMRepo = {
  find: jest.fn(),
  count: jest.fn(),
  findOne: jest.fn(),
  findAndCount: jest.fn(),
  createQueryBuilder: jest.fn(() => mockQueryBuilder),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    EventsRepository,
    {
     provide: getRepositoryToken(Event),
     useValue: mockTypeORMRepo,
    },
   ],
  }).compile();

  repository = module.get<EventsRepository>(EventsRepository);
  typeormRepo = module.get<Repository<Event>>(getRepositoryToken(Event));
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 describe('findAll', () => {
  it('deve invocar o super.findAll sem where caso não envie um termo de busca', async () => {
   const mockEvents = [{ id: '1', title: 'Evento' }] as Event[];
   mockTypeORMRepo.find.mockResolvedValueOnce(mockEvents);

   const result = await repository.findAll(0, 10);

   expect(mockTypeORMRepo.find).toHaveBeenCalledWith({
    skip: 0,
    take: 10,
    where: undefined,
   });
   expect(result).toEqual(mockEvents);
  });

  it('deve invocar o super.findAll com array ILike caso envie uma string (termo de busca)', async () => {
   const mockEvents = [{ id: '1', title: 'Rock' }] as Event[];
   mockTypeORMRepo.find.mockResolvedValueOnce(mockEvents);

   const result = await repository.findAll(0, 10, 'rock');

   expect(mockTypeORMRepo.find).toHaveBeenCalledWith({
    skip: 0,
    take: 10,
    where: [
     { title: ILike('%rock%') },
     { description: ILike('%rock%') },
     { locationName: ILike('%rock%') },
    ],
   });
   expect(result).toEqual(mockEvents);
  });

  it('deve repassar o FindOptionsWhere diretamente caso não seja uma string', async () => {
   const mockEvents = [{ id: '1', title: 'Pop' }] as Event[];
   mockTypeORMRepo.find.mockResolvedValueOnce(mockEvents);

   const customWhere: FindOptionsWhere<Event> = { isAgeRestricted: true };
   const result = await repository.findAll(0, 10, customWhere);

   expect(mockTypeORMRepo.find).toHaveBeenCalledWith({
    skip: 0,
    take: 10,
    where: customWhere,
   });
   expect(result).toEqual(mockEvents);
  });
 });

 describe('count', () => {
  it('deve invocar o super.count sem where caso não envie o termo', async () => {
   mockTypeORMRepo.count.mockResolvedValueOnce(50);

   const result = await repository.count();

   expect(mockTypeORMRepo.count).toHaveBeenCalledWith({ where: undefined });
   expect(result).toBe(50);
  });

  it('deve invocar o super.count com ILike caso envie uma string (termo de busca)', async () => {
   mockTypeORMRepo.count.mockResolvedValueOnce(5);

   const result = await repository.count('rock');

   expect(mockTypeORMRepo.count).toHaveBeenCalledWith({
    where: [
     { title: ILike('%rock%') },
     { description: ILike('%rock%') },
     { locationName: ILike('%rock%') },
    ],
   });
   expect(result).toBe(5);
  });

  it('deve repassar o FindOptionsWhere diretamente caso não seja uma string', async () => {
   mockTypeORMRepo.count.mockResolvedValueOnce(12);

   const customWhere: FindOptionsWhere<Event> = { isAgeRestricted: false };
   const result = await repository.count(customWhere);

   expect(mockTypeORMRepo.count).toHaveBeenCalledWith({
    where: customWhere,
   });
   expect(result).toBe(12);
  });
 });

 describe('findBySlug', () => {
  it('deve chamar o findOne do TypeORM com o slug correto', async () => {
   const slug = 'show-do-pedro';
   const mockEvent = { id: '1', slug };
   mockTypeORMRepo.findOne.mockResolvedValueOnce(mockEvent);

   const result = await repository.findBySlug(slug);

   expect(typeormRepo.findOne).toHaveBeenCalledWith({
    where: { slug },
   });
   expect(result).toEqual(mockEvent);
  });
 });

 describe('findByOrganizer', () => {
  it('deve chamar o findAndCount do TypeORM com os parâmetros corretos', async () => {
   const mockResult = [[{ id: '1' }], 1];
   mockTypeORMRepo.findAndCount.mockResolvedValueOnce(mockResult);

   const result = await repository.findByOrganizer('org-1', 0, 10);

   expect(typeormRepo.findAndCount).toHaveBeenCalledWith({
    where: { organizerId: 'org-1' },
    order: { eventStartDate: 'ASC' },
    skip: 0,
    take: 10,
   });
   expect(result).toEqual(mockResult);
  });
 });

 describe('findNearby (Query Logic)', () => {
  it('deve construir a query PostGIS corretamente e mapear os resultados', async () => {
   const lat = -27.59;
   const lng = -48.54;
   const radius = 5000;
   const customLimit = 20;

   const rawMockData = [{ id: 'evt-1', distance: 10 }];
   const mappedMockData = {
    id: 'evt-1',
    distance: 10,
    title: 'Mapeado',
   } as any;

   mockQueryBuilder.getRawMany.mockResolvedValueOnce(rawMockData);
   (EventMapper.fromNearbyRaw as jest.Mock).mockReturnValueOnce(
    mappedMockData,
   );

   const result = await repository.findNearby(lat, lng, radius, customLimit);

   expect(mockTypeORMRepo.createQueryBuilder).toHaveBeenCalledWith('event');
   expect(mockQueryBuilder.addSelect).toHaveBeenCalledWith(
    expect.stringContaining('ST_Distance'),
    'distance',
   );
   expect(mockQueryBuilder.where).toHaveBeenCalledWith(
    expect.stringContaining('ST_DWithin'),
    { lat, lng, radius },
   );
   expect(mockQueryBuilder.limit).toHaveBeenCalledWith(customLimit);

   expect(EventMapper.fromNearbyRaw).toHaveBeenCalledWith(rawMockData[0]);
   expect(result).toEqual([mappedMockData]);
  });

  it('deve aplicar o limite padrão (50) se nenhum limite for fornecido', async () => {
   mockQueryBuilder.getRawMany.mockResolvedValueOnce([]);

   await repository.findNearby(-23, -46, 1000);

   expect(mockQueryBuilder.limit).toHaveBeenCalledWith(50);
  });
 });
});