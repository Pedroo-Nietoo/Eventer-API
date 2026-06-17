import { SessionService } from '@infra/redis/services/session.service';
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { UsersRepository } from '@users/repository/users.repository';

@Injectable()
export class RefreshTokenUseCase {
  private readonly logger = new Logger(RefreshTokenUseCase.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly jwtService: JwtService,
    private readonly usersRepository: UsersRepository,
  ) {}

  async execute(refreshToken: string) {
    const userId = await this.sessionService.validateRefreshToken(refreshToken);

    if (!userId) {
      throw new UnauthorizedException('Refresh token inválido ou expirado.');
    }

    const dbUser = await this.usersRepository.findByIdWithDeleted(userId);

    if (!dbUser || dbUser.deletedAt) {
      await this.sessionService.invalidatePreviousSession(userId);
      throw new UnauthorizedException(
        'Acesso negado. Usuário não encontrado ou conta deletada.',
      );
    }

    await this.sessionService.invalidatePreviousSession(userId);

    const payload = { sub: dbUser.id, role: dbUser.role };
    const jwtToken = await this.jwtService.signAsync(payload);
    const newAccessToken = randomBytes(32).toString('hex');
    const newRefreshToken = randomBytes(64).toString('hex');

    await this.sessionService.createSession(
      dbUser.id,
      newAccessToken,
      newRefreshToken,
      jwtToken,
    );

    this.logger.log(
      `Sessão renovada via refresh token para o usuário ${userId}`,
    );

    return {
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
    };
  }
}
