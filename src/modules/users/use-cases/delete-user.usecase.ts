import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { UsersRepository } from '@users/repository/users.repository';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UserRole } from '@common/enums/role.enum';
import { LogoutUseCase } from '@auth/use-cases/logout.usecase';

@Injectable()
export class DeleteUserUseCase {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly logoutUseCase: LogoutUseCase,
  ) {}

  async execute(id: string, currentUser: AuthenticatedUser): Promise<void> {
    if (currentUser.role !== UserRole.ADMIN && currentUser.id !== id) {
      throw new ForbiddenException(
        'Você não tem permissão para excluir este perfil.',
      );
    }

    const result = await this.usersRepository.softDelete(id);

    if (result.affected === 0) {
      throw new NotFoundException(`Usuário com o ID ${id} não encontrado.`);
    }

    await this.logoutUseCase.execute(id);
  }
}
