import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Product trigram search compares titles, but the original index covered `text`
 *, so it was never used. Index the expression the query uses.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS content_chunks_title_trgm_idx
      ON search.content_chunks USING gin ((coalesce("title", '')) gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS content_chunks_model_version_idx
      ON search.content_chunks ("model_version", "source_type");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS search.content_chunks_title_trgm_idx;
    DROP INDEX IF EXISTS search.content_chunks_model_version_idx;
  `)
}
