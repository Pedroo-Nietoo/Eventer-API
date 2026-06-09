import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAttendeeNamesToTickets1781023724142 implements MigrationInterface {
  name = 'AddAttendeeNamesToTickets1781023724142';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tickets" ADD "attendee_name" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD "attendee_names" text array NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN "attendee_names"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" DROP COLUMN "attendee_name"`,
    );
  }
}
