export interface SendTicketEmailJob {
  tickets: { ticketId: string; token: string; attendeeName: string }[];
}
