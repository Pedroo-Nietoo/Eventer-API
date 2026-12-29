import { SendTicketsEmailDto } from '@common/dtos/send-tickets-email.dto';

/**
 * Token de injeção de dependência para o provedor de e-mail.
 */
export const MAIL_PROVIDER = Symbol('MAIL_PROVIDER');

/**
 * Porta (DIP) para envio de e-mails transacionais.
 */
export interface MailProvider {
  sendTicketsEmail(dto: SendTicketsEmailDto): Promise<boolean>;
  sendDeletionWarningEmail(to: string, userName: string): Promise<boolean>;
}
