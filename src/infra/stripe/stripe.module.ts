import { Module } from '@nestjs/common';
import { StripeService } from './stripe.service';
import { PAYMENT_GATEWAY } from './ports/payment-gateway.port';

@Module({
  providers: [
    StripeService,
    {
      provide: PAYMENT_GATEWAY,
      useExisting: StripeService,
    },
  ],
  exports: [StripeService, PAYMENT_GATEWAY],
})
export class StripeModule {}
