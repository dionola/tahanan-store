import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE EXTENSION IF NOT EXISTS vector;
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE SCHEMA IF NOT EXISTS search;

    CREATE TABLE IF NOT EXISTS search.content_chunks (
      "id" serial PRIMARY KEY NOT NULL,
      "source_type" varchar(32) NOT NULL,
      "source_id" integer NOT NULL,
      "chunk_index" integer DEFAULT 0 NOT NULL,
      "title" text,
      "url" text,
      "text" text NOT NULL,
      "metadata" jsonb,
      "embedding" vector(1024),
      "model_version" varchar(64) NOT NULL,
      "content_hash" varchar(64) NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS content_chunks_source_chunk_idx
      ON search.content_chunks ("source_type", "source_id", "chunk_index", "model_version");
    CREATE INDEX IF NOT EXISTS content_chunks_embedding_idx
      ON search.content_chunks USING hnsw ("embedding" vector_cosine_ops);
    CREATE INDEX IF NOT EXISTS content_chunks_fts_idx
      ON search.content_chunks USING gin (to_tsvector('simple', coalesce("title", '') || ' ' || "text"));
    CREATE INDEX IF NOT EXISTS content_chunks_trgm_idx
      ON search.content_chunks USING gin ("text" gin_trgm_ops);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS search.content_chunks;`)
}
