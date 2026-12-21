import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "customers_addresses" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"recipient" varchar NOT NULL,
  	"phone" varchar NOT NULL,
  	"region" varchar NOT NULL,
  	"province" varchar,
  	"city" varchar NOT NULL,
  	"barangay" varchar NOT NULL,
  	"street" varchar NOT NULL,
  	"postal_code" varchar,
  	"landmark" varchar,
  	"region_code" varchar,
  	"province_code" varchar,
  	"city_code" varchar,
  	"barangay_code" varchar,
  	"is_default" boolean DEFAULT false
  );
  
  ALTER TABLE "customers_addresses" ADD CONSTRAINT "customers_addresses_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "customers_addresses_order_idx" ON "customers_addresses" USING btree ("_order");
  CREATE INDEX "customers_addresses_parent_id_idx" ON "customers_addresses" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "customers_addresses" CASCADE;`)
}
