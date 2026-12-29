import { OrderStatus } from '@common/enums/order-status.enum';

export class OrderResponseDto {
  id!: string;
  userId!: string;
  ticketTypeId!: string;
  quantity!: number;
  unitPrice!: number;
  totalPrice!: number;
  attendeeNames!: string[];
  status!: OrderStatus;
  checkoutUrl?: string;
  createdAt!: Date;
  updatedAt!: Date;
}
