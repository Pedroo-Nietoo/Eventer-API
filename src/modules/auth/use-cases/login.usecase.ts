import { SessionService } from '@infra/redis/services/session.service';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UsersRepository } from '@users/repository/users.repository';

@Injectable()
export class LoginUseCase {
  private readonly logger = new Logger(LoginUseCase.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly jwtService: JwtService,
    private readonly usersRepository: UsersRepository,
  ) {}

  async execute(user: AuthenticatedUser) {
    const dbUser = await this.usersRepository.findByIdWithDeleted(user.id);

    if (dbUser?.deletedAt) {
      await this.usersRepository.restoreAccount(user.id);
      this.logger.log(
        `Conta reativada com sucesso para o utilizador ${user.id}`,
      );
    }

    await this.sessionService.invalidatePreviousSession(user.id);

    const payload = { sub: user.id, role: user.role };
    const jwtToken = await this.jwtService.signAsync(payload);

    const opaqueAccessToken = randomBytes(32).toString('hex');
    const opaqueRefreshToken = randomBytes(64).toString('hex');

    await this.sessionService.createSession(
      user.id,
      opaqueAccessToken,
      opaqueRefreshToken,
      jwtToken,
    );

    return {
      access_token: opaqueAccessToken,
      refresh_token: opaqueRefreshToken,
    };
  }
}
