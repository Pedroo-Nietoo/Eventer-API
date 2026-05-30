import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { Public } from '@common/decorators/public.decorator';
import { CreateUserDto } from '@users/dto/create-user.dto';
import { UpdateUserDto } from '@users/dto/update-user.dto';
import { CreateUserUseCase } from '@users/use-cases/create-user.usecase';
import { FindUserUseCase } from '@users/use-cases/find-user.usecase';
import { UpdateUserUseCase } from '@users/use-cases/update-user.usecase';
import { ListUsersUseCase } from '@users/use-cases/list-users.usecase';
import { DeleteUserUseCase } from '@users/use-cases/delete-user.usecase';
import { SwaggerUserController as Doc } from './users.swagger';
import { Roles } from '@common/decorators/roles.decorator';
import { UserRole } from '@common/enums/role.enum';
import { RolesGuard } from '@common/guards/roles.guard';
import { CurrentUser, type AuthenticatedUser } from '@common/decorators/current-user.decorator';

@Doc.Main()
@UseGuards(RolesGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly listUsersUseCase: ListUsersUseCase,
    private readonly findUserUseCase: FindUserUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly deleteUserUseCase: DeleteUserUseCase,
  ) { }

  @Doc.Create()
  @Public()
  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.createUserUseCase.execute(dto);
  }

  @Doc.FindAll()
  @Get()
  findAll(
    @Query() paginationDto: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.listUsersUseCase.execute(paginationDto, user);
  }

  @Doc.FindOne()
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.findUserUseCase.execute(id, user);
  }

  @Doc.Update()
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.updateUserUseCase.execute(id, dto, user);
  }

  //todo verificar porquê users com DeletedAt preenchido ainda estão presentes no sistema
  @Doc.Delete()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deleteUserUseCase.execute(id, user);
  }
}