import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEventDto } from './create-event.dto';
import { UpdateEventDto } from './update-event.dto';
import {
  DEFAULT_NEARBY_RADIUS_METERS,
  FindNearbyEventsDto,
  MAX_NEARBY_RADIUS_METERS,
} from './find-nearby-events.dto';

describe('Events DTOs validation', () => {
  describe('CreateEventDto', () => {
    const validPayload = {
      title: 'Show da Virada 2026',
      description: 'O maior evento do ano!',
      coverImageUrl: 'https://imagem.com/capa.png',
      isAgeRestricted: false,
      requiresDocument: false,
      eventStartDate: '2026-12-31T21:00:00Z',
      eventEndDate: '2026-12-31T23:59:00Z',
      locationName: 'Centro Multiuso',
      address: 'Rua das Flores, 123',
      latitude: -23.55052,
      longitude: -46.633308,
    };

    it('deve aceitar um payload válido completo', async () => {
      const dto = plainToInstance(CreateEventDto, validPayload);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('deve rejeitar quando eventEndDate, locationName e address estiverem ausentes', async () => {
      const payload = {
        title: validPayload.title,
        description: validPayload.description,
        coverImageUrl: validPayload.coverImageUrl,
        isAgeRestricted: validPayload.isAgeRestricted,
        requiresDocument: validPayload.requiresDocument,
        eventStartDate: validPayload.eventStartDate,
        latitude: validPayload.latitude,
        longitude: validPayload.longitude,
      };
      const dto = plainToInstance(CreateEventDto, payload);
      const errors = await validate(dto);
      const props = errors.map((e) => e.property);

      expect(props).toContain('eventEndDate');
      expect(props).toContain('locationName');
      expect(props).toContain('address');
    });
  });

  describe('UpdateEventDto', () => {
    it('deve manter eventEndDate, locationName e address opcionais', async () => {
      const dto = plainToInstance(UpdateEventDto, { title: 'Novo Título' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('FindNearbyEventsDto', () => {
    it('deve converter strings numéricas e aplicar o raio padrão', async () => {
      const dto = plainToInstance(FindNearbyEventsDto, {
        lat: '-23.55052',
        lng: '-46.633308',
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.lat).toBe(-23.55052);
      expect(dto.lng).toBe(-46.633308);
      expect(dto.radius).toBe(DEFAULT_NEARBY_RADIUS_METERS);
    });

    it('deve rejeitar lat/lng ausentes ou inválidos (NaN)', async () => {
      const dto = plainToInstance(FindNearbyEventsDto, {
        lat: 'abc',
      });
      const errors = await validate(dto);
      const props = errors.map((e) => e.property);

      expect(props).toContain('lat');
      expect(props).toContain('lng');
    });

    it('deve rejeitar lat/lng/radius fora dos limites permitidos', async () => {
      const dto = plainToInstance(FindNearbyEventsDto, {
        lat: '95',
        lng: '-200',
        radius: String(MAX_NEARBY_RADIUS_METERS + 1),
      });
      const errors = await validate(dto);
      const props = errors.map((e) => e.property);

      expect(props).toContain('lat');
      expect(props).toContain('lng');
      expect(props).toContain('radius');
    });
  });
});
