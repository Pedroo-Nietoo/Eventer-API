import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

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

@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private readonly stripe: Stripe;

  constructor(private readonly configService: ConfigService) {
    this.stripe = new Stripe(
      this.configService.getOrThrow<string>('STRIPE_SECRET_KEY'),
      {
        apiVersion: '2026-02-25.clover',
      },
    );
  }

  async createCheckoutSession(options: CheckoutSessionOptions) {
    try {
      const productData: Stripe.Checkout.SessionCreateParams.LineItem.PriceData.ProductData =
        {
          name: `${options.eventTitle} - Lote: ${options.ticketName}`,
        };

      const descriptionParts: string[] = [];
      if (options.ticketDescription) {
        descriptionParts.push(options.ticketDescription);
      }
      if (options.eventDate) {
        descriptionParts.push(`Data: ${options.eventDate}`);
      }
      if (options.eventLocation) {
        descriptionParts.push(`Local: ${options.eventLocation}`);
      }

      if (descriptionParts.length > 0) {
        productData.description = descriptionParts.join('\n');
      }

      if (options.coverImageUrl) {
        productData.images = [options.coverImageUrl];
      }

      const sessionParams: Stripe.Checkout.SessionCreateParams = {
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'brl',
              product_data: productData,
              unit_amount: Math.round(options.unitPrice * 100),
            },
            quantity: options.quantity,
          },
        ],
        mode: 'payment',
        submit_type: 'book',
        custom_text: {
          submit: {
            message:
              'Atenção: Ingresso nominal e intransferível. Seus ingressos digitais serão enviados por e-mail imediatamente após a confirmação.',
          },
        },
        success_url: `${this.configService.getOrThrow<string>('FRONTEND_URL')}/events/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${this.configService.getOrThrow<string>('FRONTEND_URL')}/events/canceled`,
        metadata: {
          orderId: options.orderId,
        },
      };

      if (options.customerEmail) {
        sessionParams.customer_email = options.customerEmail;
      }

      return await this.stripe.checkout.sessions.create(sessionParams);
    } catch (error) {
      this.logger.error('Erro ao criar sessão no Stripe', error);
      throw new InternalServerErrorException(
        'Falha ao comunicar com o gateway de pagamento.',
      );
    }
  }

  async expireCheckoutSession(sessionId: string): Promise<void> {
    try {
      await this.stripe.checkout.sessions.expire(sessionId);
    } catch (error) {
      this.logger.error(`Erro ao expirar sessão ${sessionId} no Stripe`, error);
      throw error;
    }
  }

  constructEvent(payload: Buffer, signature: string): Stripe.Event {
    return this.stripe.webhooks.constructEvent(
      payload,
      signature,
      this.configService.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
    );
  }
}
