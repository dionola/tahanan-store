import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_embedding_jobs_source_type" AS ENUM('product', 'faq', 'policy', 'page');
  CREATE TYPE "public"."enum_embedding_jobs_action" AS ENUM('index', 'delete');
  CREATE TYPE "public"."enum_embedding_jobs_status" AS ENUM('pending', 'processing', 'done', 'failed');
  CREATE TABLE "embedding_jobs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source_type" "enum_embedding_jobs_source_type" NOT NULL,
  	"source_id" numeric NOT NULL,
  	"action" "enum_embedding_jobs_action" DEFAULT 'index' NOT NULL,
  	"status" "enum_embedding_jobs_status" DEFAULT 'pending' NOT NULL,
  	"attempts" numeric DEFAULT 0,
  	"error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "embedding_jobs_id" integer;
  CREATE INDEX "embedding_jobs_source_id_idx" ON "embedding_jobs" USING btree ("source_id");
  CREATE INDEX "embedding_jobs_status_idx" ON "embedding_jobs" USING btree ("status");
  CREATE INDEX "embedding_jobs_updated_at_idx" ON "embedding_jobs" USING btree ("updated_at");
  CREATE INDEX "embedding_jobs_created_at_idx" ON "embedding_jobs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_embedding_jobs_fk" FOREIGN KEY ("embedding_jobs_id") REFERENCES "public"."embedding_jobs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_embedding_jobs_id_idx" ON "payload_locked_documents_rels" USING btree ("embedding_jobs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "embedding_jobs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "embedding_jobs" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_embedding_jobs_fk";
  
  DROP INDEX "payload_locked_documents_rels_embedding_jobs_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "embedding_jobs_id";
  DROP TYPE "public"."enum_embedding_jobs_source_type";
  DROP TYPE "public"."enum_embedding_jobs_action";
  DROP TYPE "public"."enum_embedding_jobs_status";`)
}
