import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** One product per item: each color is a variant with its own name, family, swatch and photos. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "products_variants" ADD COLUMN IF NOT EXISTS "color" varchar;
    ALTER TABLE "products_variants" ADD COLUMN IF NOT EXISTS "color_family" varchar;
    ALTER TABLE "products_variants" ADD COLUMN IF NOT EXISTS "swatch" varchar;
    ALTER TABLE "products_external_images" ADD COLUMN IF NOT EXISTS "variant_sku" varchar;
    CREATE INDEX IF NOT EXISTS "products_variants_color_family_idx" ON "products_variants" USING btree ("color_family");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "products_variants_color_family_idx";
    ALTER TABLE "products_external_images" DROP COLUMN IF EXISTS "variant_sku";
    ALTER TABLE "products_variants" DROP COLUMN IF EXISTS "swatch";
    ALTER TABLE "products_variants" DROP COLUMN IF EXISTS "color_family";
    ALTER TABLE "products_variants" DROP COLUMN IF EXISTS "color";
  `)
}
