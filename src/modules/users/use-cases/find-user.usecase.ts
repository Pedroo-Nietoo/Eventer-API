import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { UsersRepository } from '@users/repository/users.repository';
import { UserMapper } from '@users/mappers/user.mapper';
import { UserResponseDto } from '@users/dto/user-response.dto';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UserRole } from '@common/enums/role.enum';

@Injectable()
export class FindUserUseCase {
  constructor(private readonly usersRepository: UsersRepository) {}

  async execute(
    id: string,
    currentUser: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    const user = await this.usersRepository.findById(id);

    if (!user) {
      throw new NotFoundException(`Usuário com o ID ${id} não encontrado.`);
    }

    const isSelf = currentUser.id === id;
    const isAdmin = currentUser.role === UserRole.ADMIN;
    const isEventCreator = user.role === UserRole.EVENT_CREATOR;

    if (!isSelf && !isAdmin && !isEventCreator) {
      throw new ForbiddenException(
        'Você não tem permissão para acessar o perfil privado deste usuário.',
      );
    }

    const includeEmail = isSelf || isAdmin;
    return UserMapper.toResponse(user, { includeEmail });
  }
}
