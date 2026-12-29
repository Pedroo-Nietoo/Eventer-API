import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpStatus,
  HttpCode,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { PaginationDto } from '@common/dtos/pagination.dto';
import { CreateTicketTypeUseCase } from '@ticket-types/use-cases/create-ticket-type.usecase';
import { ListTicketTypesUseCase } from '@ticket-types/use-cases/list-ticket-types.usecase';
import { FindTicketTypeUseCase } from '@ticket-types/use-cases/find-ticket-type.usecase';
import { UpdateTicketTypeUseCase } from '@ticket-types/use-cases/update-ticket-type.usecase';
import { DeleteTicketTypeUseCase } from '@ticket-types/use-cases/delete-ticket-type.usecase';
import { CreateTicketTypeDto } from '@ticket-types/dto/create-ticket-type.dto';
import { UpdateTicketTypeDto } from '@ticket-types/dto/update-ticket-type.dto';
import { SwaggerTicketTypeController as Doc } from './ticket-types.swagger';
import { RolesGuard } from '@common/guards/roles.guard';
import { Roles } from '@common/decorators/roles.decorator';
import { UserRole } from '@common/enums/role.enum';
import { CurrentUser } from '@common/decorators/current-user.decorator';

@Doc.Main()
@UseGuards(RolesGuard)
@Controller('ticket-types')
export class TicketTypesController {
  constructor(
    private readonly createTicketTypeUseCase: CreateTicketTypeUseCase,
    private readonly listTicketTypesUseCase: ListTicketTypesUseCase,
    private readonly findTicketTypeUseCase: FindTicketTypeUseCase,
    private readonly updateTicketTypeUseCase: UpdateTicketTypeUseCase,
    private readonly deleteTicketTypeUseCase: DeleteTicketTypeUseCase,
  ) {}

  @Doc.Create()
  @Roles({ deny: [UserRole.USER] })
  @Post()
  create(
    @Body() createTicketTypeDto: CreateTicketTypeDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    return this.createTicketTypeUseCase.execute(
      createTicketTypeDto,
      userId,
      role,
    );
  }

  @Doc.FindAll()
  @Get()
  findAll(
    @Query('eventId', ParseUUIDPipe) eventId: string,
    @Query() paginationDto: PaginationDto,
  ) {
    return this.listTicketTypesUseCase.execute(eventId, paginationDto);
  }

  @Doc.FindOne()
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.findTicketTypeUseCase.execute(id);
  }

  @Doc.Update()
  @Roles({ deny: [UserRole.USER] })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTicketTypeDto: UpdateTicketTypeDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    return this.updateTicketTypeUseCase.execute(
      id,
      updateTicketTypeDto,
      userId,
      role,
    );
  }

  @Doc.Delete()
  @Roles({ deny: [UserRole.USER] })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    return this.deleteTicketTypeUseCase.execute(id, userId, role);
  }
}
