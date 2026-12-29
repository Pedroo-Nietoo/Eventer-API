export const TICKET_TYPE_CACHE_KEYS = {
  byId: (id: string) => `ticket-types:id:${id}`,
  listByEvent: (eventId: string, page: number, limit: number) =>
    `ticket-types:event:${eventId}:${page}:${limit}`,
  listByEventPattern: (eventId: string) => `ticket-types:event:${eventId}:*`,
  allListsPattern: 'ticket-types:event:*',
};
