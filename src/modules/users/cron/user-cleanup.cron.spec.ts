import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersRepository } from '@users/repository/users.repository';
import { MailService } from '@services/mail/mail.service';
import { UserCleanupCron } from './user-cleanup.cron';

jest.mock('bcrypt');

describe('UserCleanupCron', () => {
  let cronService: UserCleanupCron;
  let usersRepository: jest.Mocked<UsersRepository>;
  let mailService: jest.Mocked<MailService>;

  const SYSTEM_DATE = new Date('2026-06-10T12:00:00.000Z');

  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(SYSTEM_DATE);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(async () => {
    const mockUsersRepository = {
      findPendingDeletionWarning: jest.fn(),
      findExpiredForHardDelete: jest.fn(),
      hasRelatedRecords: jest.fn().mockResolvedValue(false),
      anonymizeUser: jest.fn(),
      hardDelete: jest.fn(),
    };

    const mockMailService = {
      sendDeletionWarningEmail: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserCleanupCron,
        { provide: UsersRepository, useValue: mockUsersRepository },
        { provide: MailService, useValue: mockMailService },
      ],
    }).compile();

    cronService = module.get<UserCleanupCron>(UserCleanupCron);
    usersRepository = module.get(UsersRepository);
    mailService = module.get(MailService);

    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('deve estar definido', () => {
    expect(cronService).toBeDefined();
  });

  describe('handleUserWarningAndDeletion', () => {
    it('deve executar o ciclo completo de aviso e eliminação', async () => {
      const mockUsersToWarn = [
        { id: '1', email: 'user1@test.com', username: 'user1' },
      ];
      const mockUsersToDelete = [
        { id: '2', email: 'user2@test.com', username: 'user2' },
      ];

      usersRepository.findPendingDeletionWarning.mockResolvedValue(mockUsersToWarn as any);
      usersRepository.findExpiredForHardDelete.mockResolvedValue(mockUsersToDelete as any);

      await cronService.handleUserWarningAndDeletion();

      const expectedStartWarningDate = new Date(SYSTEM_DATE);
      expectedStartWarningDate.setUTCHours(0, 0, 0, 0);
      expectedStartWarningDate.setUTCDate(expectedStartWarningDate.getUTCDate() - 24);

      const expectedEndWarningDate = new Date(SYSTEM_DATE);
      expectedEndWarningDate.setUTCHours(0, 0, 0, 0);
      expectedEndWarningDate.setUTCDate(expectedEndWarningDate.getUTCDate() - 23);

      expect(usersRepository.findPendingDeletionWarning).toHaveBeenCalledWith(
        expectedStartWarningDate,
        expectedEndWarningDate,
      );
      expect(mailService.sendDeletionWarningEmail).toHaveBeenCalledWith(
        'user1@test.com',
        'user1',
      );
      expect(mailService.sendDeletionWarningEmail).toHaveBeenCalledTimes(1);

      const expectedDeletionDate = new Date(SYSTEM_DATE);
      expectedDeletionDate.setUTCDate(expectedDeletionDate.getUTCDate() - 30);

      expect(usersRepository.findExpiredForHardDelete).toHaveBeenCalledWith(
        expectedDeletionDate,
      );
      expect(usersRepository.hardDelete).toHaveBeenCalledWith('2');
      expect(usersRepository.hardDelete).toHaveBeenCalledTimes(1);
    });

    it('deve continuar processando o lote se o envio de aviso falhar para um utilizador', async () => {
      const mockUsersToWarn = [
        { id: '1', email: 'fail@test.com', username: 'fail' },
        { id: '2', email: 'ok@test.com', username: 'ok' },
      ];
      usersRepository.findPendingDeletionWarning.mockResolvedValue(mockUsersToWarn as any);
      usersRepository.findExpiredForHardDelete.mockResolvedValue([]);
      mailService.sendDeletionWarningEmail
        .mockRejectedValueOnce(new Error('SMTP down'))
        .mockResolvedValueOnce(undefined);

      await cronService.handleUserWarningAndDeletion();

      expect(mailService.sendDeletionWarningEmail).toHaveBeenCalledTimes(2);
      expect(mailService.sendDeletionWarningEmail).toHaveBeenNthCalledWith(
        2,
        'ok@test.com',
        'ok',
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Falha ao enviar aviso de eliminação para o utilizador 1 (fail@test.com):',
        expect.any(Error),
      );
    });

    it('deve continuar processando o lote se o hardDelete falhar para um utilizador', async () => {
      const mockUsersToDelete = [
        { id: '1', email: 'fail@test.com', username: 'fail' },
        { id: '2', email: 'ok@test.com', username: 'ok' },
      ];
      usersRepository.findPendingDeletionWarning.mockResolvedValue([]);
      usersRepository.findExpiredForHardDelete.mockResolvedValue(mockUsersToDelete as any);
      usersRepository.hardDelete
        .mockRejectedValueOnce(new Error('FK constraint'))
        .mockResolvedValueOnce(undefined);

      await cronService.handleUserWarningAndDeletion();

      expect(usersRepository.hardDelete).toHaveBeenCalledTimes(2);
      expect(usersRepository.hardDelete).toHaveBeenNthCalledWith(2, '2');
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Falha ao eliminar permanentemente o utilizador 1 (fail@test.com):',
        expect.any(Error),
      );
    });

    it('não deve enviar e-mails ou eliminar se não houver utilizadores', async () => {
      usersRepository.findPendingDeletionWarning.mockResolvedValue([]);
      usersRepository.findExpiredForHardDelete.mockResolvedValue([]);

      await cronService.handleUserWarningAndDeletion();

      expect(mailService.sendDeletionWarningEmail).not.toHaveBeenCalled();
      expect(usersRepository.hasRelatedRecords).not.toHaveBeenCalled();
      expect(usersRepository.anonymizeUser).not.toHaveBeenCalled();
      expect(usersRepository.hardDelete).not.toHaveBeenCalled();
    });

    it('deve anonimizar utilizador com registros vinculados em vez de fazer hardDelete', async () => {
      const userId = '12345678-abcd-ef01-2345-6789abcdef01';
      const mockUsersToDelete = [
        { id: userId, email: 'buyer@test.com', username: 'buyer' },
      ];
      usersRepository.findPendingDeletionWarning.mockResolvedValue([]);
      usersRepository.findExpiredForHardDelete.mockResolvedValue(
        mockUsersToDelete as any,
      );
      usersRepository.hasRelatedRecords.mockResolvedValueOnce(true);
      (bcrypt.hash as jest.Mock).mockResolvedValueOnce('$2b$10$randomhash');

      await cronService.handleUserWarningAndDeletion();

      expect(usersRepository.hasRelatedRecords).toHaveBeenCalledWith(userId);
      expect(bcrypt.hash).toHaveBeenCalledWith(expect.any(String), 10);
      expect(usersRepository.anonymizeUser).toHaveBeenCalledWith(userId, {
        username: 'deleted-user-12345678',
        email: `deleted+${userId}@anonymized.local`,
        password: '$2b$10$randomhash',
      });
      expect(usersRepository.hardDelete).not.toHaveBeenCalled();
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        `Utilizador ${userId} anonimizado por possuir registros vinculados (LGPD).`,
      );
    });

    it('deve anonimizar utilizadores com vínculos e eliminar os sem vínculos no mesmo lote', async () => {
      const linkedUserId = 'aaaaaaaa-1111-2222-3333-444444444444';
      const orphanUserId = 'bbbbbbbb-1111-2222-3333-444444444444';
      const mockUsersToDelete = [
        { id: linkedUserId, email: 'linked@test.com', username: 'linked' },
        { id: orphanUserId, email: 'orphan@test.com', username: 'orphan' },
      ];
      usersRepository.findPendingDeletionWarning.mockResolvedValue([]);
      usersRepository.findExpiredForHardDelete.mockResolvedValue(
        mockUsersToDelete as any,
      );
      usersRepository.hasRelatedRecords
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      (bcrypt.hash as jest.Mock).mockResolvedValueOnce('$2b$10$randomhash2');

      await cronService.handleUserWarningAndDeletion();

      expect(usersRepository.anonymizeUser).toHaveBeenCalledTimes(1);
      expect(usersRepository.anonymizeUser).toHaveBeenCalledWith(linkedUserId, {
        username: 'deleted-user-aaaaaaaa',
        email: `deleted+${linkedUserId}@anonymized.local`,
        password: '$2b$10$randomhash2',
      });
      expect(usersRepository.hardDelete).toHaveBeenCalledTimes(1);
      expect(usersRepository.hardDelete).toHaveBeenCalledWith(orphanUserId);
    });

    it('deve continuar processando o lote se a anonimização falhar para um utilizador', async () => {
      const failId = 'cccccccc-1111-2222-3333-444444444444';
      const okId = 'dddddddd-1111-2222-3333-444444444444';
      usersRepository.findPendingDeletionWarning.mockResolvedValue([]);
      usersRepository.findExpiredForHardDelete.mockResolvedValue([
        { id: failId, email: 'fail@test.com', username: 'fail' },
        { id: okId, email: 'ok@test.com', username: 'ok' },
      ] as any);
      usersRepository.hasRelatedRecords
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      (bcrypt.hash as jest.Mock).mockResolvedValueOnce('$2b$10$randomhash3');
      usersRepository.anonymizeUser.mockRejectedValueOnce(new Error('DB error'));

      await cronService.handleUserWarningAndDeletion();

      expect(usersRepository.hardDelete).toHaveBeenCalledWith(okId);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        `Falha ao eliminar permanentemente o utilizador ${failId} (fail@test.com):`,
        expect.any(Error),
      );
    });
  });
});