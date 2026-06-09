import { Test, TestingModule } from '@nestjs/testing';
import { TicketsController } from './tickets.controller';
import { CreateTicketUseCase } from '@tickets/use-cases/create-ticket.usecase';
import { ValidateTicketUseCase } from '@tickets/use-cases/validate-ticket.usecase';
import { ListTicketsUseCase } from '@tickets/use-cases/list-tickets.usecase';
import { FindTicketUseCase } from '@tickets/use-cases/find-ticket.usecase';
import { UpdateTicketUseCase } from '@tickets/use-cases/update-ticket.usecase';
import { DeleteTicketUseCase } from '@tickets/use-cases/delete-ticket.usecase';
import { UserRole } from '@common/enums/role.enum';

describe('TicketsController', () => {
  let controller: TicketsController;
  let createTicketUseCase: CreateTicketUseCase;
  let validateTicketUseCase: ValidateTicketUseCase;
  let listTicketsUseCase: ListTicketsUseCase;
  let findTicketUseCase: FindTicketUseCase;
  let updateTicketUseCase: UpdateTicketUseCase;
  let deleteTicketUseCase: DeleteTicketUseCase;

  const mockCreateTicketUseCase = { execute: jest.fn() };
  const mockValidateTicketUseCase = { execute: jest.fn() };
  const mockListTicketsUseCase = { execute: jest.fn() };
  const mockFindTicketUseCase = { execute: jest.fn() };
  const mockUpdateTicketUseCase = { execute: jest.fn() };
  const mockDeleteTicketUseCase = { execute: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TicketsController],
      providers: [
        { provide: CreateTicketUseCase, useValue: mockCreateTicketUseCase },
        { provide: ValidateTicketUseCase, useValue: mockValidateTicketUseCase },
        { provide: ListTicketsUseCase, useValue: mockListTicketsUseCase },
        { provide: FindTicketUseCase, useValue: mockFindTicketUseCase },
        { provide: UpdateTicketUseCase, useValue: mockUpdateTicketUseCase },
        { provide: DeleteTicketUseCase, useValue: mockDeleteTicketUseCase },
      ],
    }).compile();

    controller = module.get<TicketsController>(TicketsController);
    createTicketUseCase = module.get<CreateTicketUseCase>(CreateTicketUseCase);
    validateTicketUseCase = module.get<ValidateTicketUseCase>(ValidateTicketUseCase);
    listTicketsUseCase = module.get<ListTicketsUseCase>(ListTicketsUseCase);
    findTicketUseCase = module.get<FindTicketUseCase>(FindTicketUseCase);
    updateTicketUseCase = module.get<UpdateTicketUseCase>(UpdateTicketUseCase);
    deleteTicketUseCase = module.get<DeleteTicketUseCase>(DeleteTicketUseCase);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const userId = 'user-uuid-123';
  const role = UserRole.USER;

  describe('create', () => {
    it('deve chamar CreateTicketUseCase.execute com DTO, userId e role', async () => {
      const dto: any = { ticketTypeId: 'type-1', eventId: 'event-1' };
      const expectedResult: any = [{ id: 'ticket-1' }];

      mockCreateTicketUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.create(dto, userId, role);

      expect(createTicketUseCase.execute).toHaveBeenCalledWith(dto, userId, 1, [], userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('validate', () => {
    it('deve chamar ValidateTicketUseCase.execute com o qrCode, userId e role', async () => {
      const dto: any = { qrCode: 'token-abc' };
      const expectedResult: any = { success: true };

      mockValidateTicketUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.validate(dto, userId, role);

      expect(validateTicketUseCase.execute).toHaveBeenCalledWith('token-abc', userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findAll', () => {
    it('deve chamar ListTicketsUseCase.execute com a paginação, userId e role', async () => {
      const paginationDto: any = { page: 1, limit: 10 };
      const expectedResult: any = { data: [], meta: {} };

      mockListTicketsUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findAll(paginationDto, userId, role);

      expect(listTicketsUseCase.execute).toHaveBeenCalledWith(paginationDto, userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('findOne', () => {
    it('deve chamar FindTicketUseCase.execute com o ID, userId e role', async () => {
      const id = 'ticket-uuid-123';
      const expectedResult: any = { id, status: 'VALID' };

      mockFindTicketUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.findOne(id, userId, role);

      expect(findTicketUseCase.execute).toHaveBeenCalledWith(id, userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('update', () => {
    it('deve chamar UpdateTicketUseCase.execute com o ID, DTO, userId e role', async () => {
      const id = 'ticket-uuid-123';
      const dto: any = { status: 'CANCELLED' };
      const expectedResult: any = { id, status: 'CANCELLED' };

      mockUpdateTicketUseCase.execute.mockResolvedValue(expectedResult);

      const result = await controller.update(id, dto, userId, role);

      expect(updateTicketUseCase.execute).toHaveBeenCalledWith(id, dto, userId, role);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('remove', () => {
    it('deve chamar DeleteTicketUseCase.execute com o ID, userId e role', async () => {
      const id = 'ticket-uuid-123';

      mockDeleteTicketUseCase.execute.mockResolvedValue(undefined);

      const result = await controller.remove(id, userId, role);

      expect(deleteTicketUseCase.execute).toHaveBeenCalledWith(id, userId, role);
      expect(result).toBeUndefined();
    });
  });
});