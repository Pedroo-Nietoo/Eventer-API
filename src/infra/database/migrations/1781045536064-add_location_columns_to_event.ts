import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLocationColumnsToEvent1781045536064 implements MigrationInterface {
  name = 'AddLocationColumnsToEvent1781045536064';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "eventDate"`);
    await queryRunner.query(
      `ALTER TABLE "events" ADD "event_start_date" TIMESTAMP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD "event_end_date" TIMESTAMP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD "location_name" character varying NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "events" ADD "address" text NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "address"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "location_name"`);
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN "event_end_date"`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN "event_start_date"`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD "eventDate" TIMESTAMP NOT NULL`,
    );
  }
}
