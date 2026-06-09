import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { UsersRepository } from '@users/repository/users.repository';
import { MailService } from '@services/mail/mail.service';

@Injectable()
export class UserCleanupCron {
  private readonly logger = new Logger(UserCleanupCron.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly mailService: MailService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleUserWarningAndDeletion() {
    this.logger.log('A iniciar rotina de verificação de contas eliminadas...');
    await this.warnUsersPendingDeletion();
    await this.permanentlyDeleteUsers();
  }

  private async warnUsersPendingDeletion() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const warningDateStart = new Date(today);
    warningDateStart.setDate(today.getDate() - 24);

    const warningDateEnd = new Date(today);
    warningDateEnd.setDate(today.getDate() - 23);

    this.logger.debug(
      `Verificando utilizadores a avisar entre ${warningDateStart.toISOString()} e ${warningDateEnd.toISOString()}`,
    );

    const usersToWarn = await this.usersRepository.findPendingDeletionWarning(
      warningDateStart,
      warningDateEnd,
    );

    for (const user of usersToWarn) {
      await this.mailService.sendDeletionWarningEmail(
        user.email,
        user.username,
      );
    }

    if (usersToWarn.length > 0) {
      this.logger.log(
        `Avisos de eliminação enviados a ${usersToWarn.length} utilizador(es).`,
      );
    }
  }

  private async permanentlyDeleteUsers() {
    const deletionDate = new Date();

    deletionDate.setDate(deletionDate.getDate() - 30);

    this.logger.debug(
      `Buscando usuários deletados ANTES de: ${deletionDate.toISOString()}`,
    );

    const usersToDelete =
      await this.usersRepository.findExpiredForHardDelete(deletionDate);

    for (const user of usersToDelete) {
      await this.usersRepository.hardDelete(user.id);
      this.logger.log(
        `Utilizador ${user.id} (${user.email}) eliminado permanentemente do sistema.`,
      );
    }
  }
}
