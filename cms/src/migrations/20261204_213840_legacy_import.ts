import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "products_external_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar NOT NULL,
  	"is_main" boolean DEFAULT false
  );
  
  ALTER TABLE "banners" ALTER COLUMN "image_id" DROP NOT NULL;
  ALTER TABLE "products" ADD COLUMN "source_id" varchar;
  ALTER TABLE "banners" ADD COLUMN "external_image_url" varchar;
  ALTER TABLE "products_external_images" ADD CONSTRAINT "products_external_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "products_external_images_order_idx" ON "products_external_images" USING btree ("_order");
  CREATE INDEX "products_external_images_parent_id_idx" ON "products_external_images" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "products_source_id_idx" ON "products" USING btree ("source_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "products_external_images" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "products_external_images" CASCADE;
  DROP INDEX "products_source_id_idx";
  ALTER TABLE "banners" ALTER COLUMN "image_id" SET NOT NULL;
  ALTER TABLE "products" DROP COLUMN "source_id";
  ALTER TABLE "banners" DROP COLUMN "external_image_url";`)
}
