import { User } from '@users/entities/user.entity';
import { UserResponseDto } from '@users/dto/user-response.dto';

export interface UserMapperOptions {
  includeEmail?: boolean;
}

export class UserMapper {
  static toResponse(
    user: User,
    options: UserMapperOptions = {},
  ): UserResponseDto {
    const { includeEmail = true } = options;

    return {
      id: user.id,
      username: user.username,
      ...(includeEmail ? { email: user.email } : {}),
      profilePicture: user.profilePicture,
    };
  }

  static toResponseList(
    users: User[],
    options: UserMapperOptions = {},
  ): UserResponseDto[] {
    return users.map((user) => this.toResponse(user, options));
  }
}
