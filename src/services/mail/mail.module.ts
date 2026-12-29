import { Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { MAIL_PROVIDER } from './ports/mail-provider.port';

@Module({
  providers: [
    MailService,
    {
      provide: MAIL_PROVIDER,
      useExisting: MailService,
    },
  ],
  exports: [MailService, MAIL_PROVIDER],
})
export class MailModule {}
