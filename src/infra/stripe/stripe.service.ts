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
          name: `${options.eventTitle} - ${options.ticketName}`,
        };

      if (options.ticketDescription) {
        productData.description = options.ticketDescription;
      }

      if (options.coverImageUrl) {
        productData.images = [options.coverImageUrl];
      }

      return await this.stripe.checkout.sessions.create({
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
              'Seus ingressos digitais serão enviados por e-mail imediatamente após a confirmação.',
          },
        },
        success_url: `${this.configService.getOrThrow<string>('FRONTEND_URL')}/events/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${this.configService.getOrThrow<string>('FRONTEND_URL')}/events/canceled`,
        metadata: {
          orderId: options.orderId,
        },
      });
    } catch (error) {
      this.logger.error('Erro ao criar sessão no Stripe', error);
      throw new InternalServerErrorException(
        'Falha ao comunicar com o gateway de pagamento.',
      );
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
