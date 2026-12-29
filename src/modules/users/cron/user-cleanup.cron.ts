import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as bcrypt from 'bcrypt';
import * as crypto from 'node:crypto';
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
    today.setUTCHours(0, 0, 0, 0);

    const warningDateStart = new Date(today);
    warningDateStart.setUTCDate(today.getUTCDate() - 24);

    const warningDateEnd = new Date(today);
    warningDateEnd.setUTCDate(today.getUTCDate() - 23);

    this.logger.debug(
      `Verificando utilizadores a avisar entre ${warningDateStart.toISOString()} e ${warningDateEnd.toISOString()}`,
    );

    const usersToWarn = await this.usersRepository.findPendingDeletionWarning(
      warningDateStart,
      warningDateEnd,
    );

    let warnedCount = 0;

    for (const user of usersToWarn) {
      try {
        await this.mailService.sendDeletionWarningEmail(
          user.email,
          user.username,
        );
        warnedCount++;
      } catch (error) {
        this.logger.error(
          `Falha ao enviar aviso de eliminação para o utilizador ${user.id} (${user.email}):`,
          error,
        );
      }
    }

    if (warnedCount > 0) {
      this.logger.log(
        `Avisos de eliminação enviados a ${warnedCount} utilizador(es).`,
      );
    }
  }

  private async permanentlyDeleteUsers() {
    const deletionDate = new Date();

    deletionDate.setUTCDate(deletionDate.getUTCDate() - 30);

    this.logger.debug(
      `Buscando usuários deletados ANTES de: ${deletionDate.toISOString()}`,
    );

    const usersToDelete =
      await this.usersRepository.findExpiredForHardDelete(deletionDate);

    for (const user of usersToDelete) {
      try {
        const hasRelations = await this.usersRepository.hasRelatedRecords(
          user.id,
        );

        if (hasRelations) {
          const randomPassword = await bcrypt.hash(
            crypto.randomBytes(32).toString('hex'),
            10,
          );
          await this.usersRepository.anonymizeUser(user.id, {
            username: `deleted-user-${user.id.slice(0, 8)}`,
            email: `deleted+${user.id}@anonymized.local`,
            password: randomPassword,
          });
          this.logger.log(
            `Utilizador ${user.id} anonimizado por possuir registros vinculados (LGPD).`,
          );
        } else {
          await this.usersRepository.hardDelete(user.id);
          this.logger.log(
            `Utilizador ${user.id} (${user.email}) eliminado permanentemente do sistema.`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Falha ao eliminar permanentemente o utilizador ${user.id} (${user.email}):`,
          error,
        );
      }
    }
  }
}
