import type Stripe from 'stripe';

/**
 * Token de injeção de dependência para o gateway de pagamento.
 */
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface CheckoutSessionOptions {
  orderId: string;
  ticketName: string;
  ticketDescription?: string;
  unitPrice: number;
  quantity: number;
  eventTitle: string;
  coverImageUrl?: string;
  eventDate?: string;
  eventLocation?: string;
  customerEmail?: string;
}

/**
 * Porta (DIP) para operações de checkout e webhook do gateway de pagamento.
 */
export interface PaymentGateway {
  createCheckoutSession(
    options: CheckoutSessionOptions,
  ): Promise<Stripe.Checkout.Session>;
  expireCheckoutSession(sessionId: string): Promise<void>;
  constructEvent(payload: Buffer, signature: string): Stripe.Event;
}
