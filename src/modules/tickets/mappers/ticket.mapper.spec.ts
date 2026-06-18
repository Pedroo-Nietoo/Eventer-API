import { TicketMapper } from './ticket.mapper';
import { TicketStatus } from '@tickets/entities/ticket.entity';

describe('TicketMapper', () => {
 const baseDate = new Date('2026-10-15T20:00:00Z');

 describe('toResponse', () => {
  it('deve mapear a entidade completa com todas as relações (User, TicketType, Event)', () => {
   const mockFullEntity = {
    id: 'ticket-123',
    qrCode: 'abc-123-qr',
    status: TicketStatus.VALID,
    attendeeName: 'João Silva',
    createdAt: baseDate,
    purchasePrice: 150.99,
    user: {
     id: 'user-456',
     username: 'pedronieto',
     email: 'pedro@test.com',
     password: 'hashed_password_ignored',
    },
    ticketType: {
     id: 'lote-789',
     name: 'Lote VIP',
     price: 150.99,
     totalQuantity: 100,
     event: {
      id: 'event-000',
      organizerId: 'org-123',
      slug: 'nestjs-summit',
      title: 'NestJS Summit',
      description: 'Descrição completa',
      coverImageUrl: 'https://image.com',
      isAgeRestricted: false,
      requiresDocument: true,
      eventStartDate: baseDate,
      eventEndDate: baseDate,
      locationName: 'Arena',
      address: 'Rua Principal 123',
      location: { lat: -23.5, lng: -46.6 },
      createdAt: baseDate,
     },
    },
   } as any;

   const result = TicketMapper.toResponse(mockFullEntity);

   expect(result).toEqual({
    id: 'ticket-123',
    qrCode: 'abc-123-qr',
    status: TicketStatus.VALID,
    attendeeName: 'João Silva',
    createdAt: baseDate,
    purchasePrice: 150.99,
    user: {
     id: 'user-456',
     username: 'pedronieto',
     email: 'pedro@test.com',
    },
    ticketType: {
     id: 'lote-789',
     name: 'Lote VIP',
     price: 150.99,
     event: {
      id: 'event-000',
      organizerId: 'org-123',
      slug: 'nestjs-summit',
      title: 'NestJS Summit',
      description: 'Descrição completa',
      coverImageUrl: 'https://image.com',
      isAgeRestricted: false,
      requiresDocument: true,
      eventStartDate: baseDate,
      eventEndDate: baseDate,
      locationName: 'Arena',
      address: 'Rua Principal 123',
      location: { lat: -23.5, lng: -46.6 },
      createdAt: baseDate,
     },
    },
   });

   expect((result.user as any).password).toBeUndefined();
  });

  it('deve mapear a entidade com segurança quando relações estiverem ausentes (undefined)', () => {
   const mockPartialEntity = {
    id: 'ticket-999',
    qrCode: 'xyz-999-qr',
    status: TicketStatus.CANCELLED,
    attendeeName: null,
    createdAt: baseDate,
    purchasePrice: 50.99,
    ticketType: {
     id: 'lote-333',
     name: 'Pista',
     price: 50.99,
    },
   } as any;

   const result = TicketMapper.toResponse(mockPartialEntity);

   expect(result.id).toBe('ticket-999');
   expect(result.attendeeName).toBeNull();
   expect(result.user).toBeUndefined();
   expect(result.ticketType?.event).toBeUndefined();
  });
 });

 describe('toResponseList', () => {
  it('deve mapear um array de entidades para um array de DTOs', () => {
   const mockEntities = [
    { id: 't-1', attendeeName: 'João', ticketType: { name: 'VIP' } },
    { id: 't-2', attendeeName: 'Maria', ticketType: { name: 'Pista' } },
   ] as any[];

   const result = TicketMapper.toResponseList(mockEntities);

   expect(result).toHaveLength(2);
   expect(result[0].id).toBe('t-1');
   expect(result[0].attendeeName).toBe('João');
   expect(result[0].ticketType?.name).toBe('VIP');
   expect(result[1].id).toBe('t-2');
   expect(result[1].attendeeName).toBe('Maria');
   expect(result[1].ticketType?.name).toBe('Pista');
  });

  it('deve retornar um array vazio se receber um array vazio', () => {
   expect(TicketMapper.toResponseList([])).toEqual([]);
  });
 });
});