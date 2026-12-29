import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Point } from 'geojson';
import { TicketType } from '@ticket-types/entities/ticket-type.entity';
import { User } from '@users/entities/user.entity';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  slug?: string;

  @Column()
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ nullable: true })
  coverImageUrl!: string;

  @Column({ name: 'is_age_restricted', type: 'boolean', default: false })
  isAgeRestricted!: boolean;

  @Column({ name: 'requires_document', type: 'boolean', default: false })
  requiresDocument!: boolean;

  @Column({ name: 'event_start_date', type: 'timestamp' })
  eventStartDate!: Date;

  @Column({ name: 'event_end_date', type: 'timestamp' })
  eventEndDate!: Date;

  @Column({ name: 'location_name', type: 'varchar' })
  locationName!: string;

  @Column({ name: 'address', type: 'text' })
  address!: string;

  @Index({ spatial: true })
  @Column({
    type: 'geography',
    spatialFeatureType: 'Point',
    srid: 4326,
  })
  location!: Point;

  @OneToMany(() => TicketType, (ticketType) => ticketType.event)
  ticketTypes!: TicketType[];

  @ManyToOne(() => User, (user) => user.organizedEvents, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'organizer_id' })
  organizer!: User;

  @Column({ name: 'organizer_id' })
  organizerId!: string;

  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt!: Date;
}
