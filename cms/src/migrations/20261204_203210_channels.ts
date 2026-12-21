import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_conversations_messages_direction" AS ENUM('inbound', 'outbound');
  CREATE TYPE "public"."enum_conversations_channel" AS ENUM('messenger', 'instagram', 'web');
  CREATE TYPE "public"."enum_conversations_status" AS ENUM('open', 'handoff', 'closed');
  CREATE TYPE "public"."enum_settings_chatbot_tone" AS ENUM('english', 'taglish', 'tagalog');
  CREATE TABLE "conversations_messages" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"direction" "enum_conversations_messages_direction" NOT NULL,
  	"text" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"message_id" varchar,
  	"actor" varchar
  );
  
  CREATE TABLE "conversations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"channel" "enum_conversations_channel" DEFAULT 'messenger' NOT NULL,
  	"external_user_id" varchar NOT NULL,
  	"display_name" varchar,
  	"customer_id" integer,
  	"status" "enum_conversations_status" DEFAULT 'open' NOT NULL,
  	"assigned_to_id" integer,
  	"last_message_at" timestamp(3) with time zone,
  	"handoff_reason" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "conversations_id" integer;
  ALTER TABLE "settings" ADD COLUMN "chatbot_messenger_enabled" boolean DEFAULT true;
  ALTER TABLE "settings" ADD COLUMN "chatbot_instagram_enabled" boolean DEFAULT true;
  ALTER TABLE "settings" ADD COLUMN "chatbot_tone" "enum_settings_chatbot_tone" DEFAULT 'taglish';
  ALTER TABLE "settings" ADD COLUMN "chatbot_handoff_message" varchar DEFAULT 'I’m connecting you to a human from our team.';
  ALTER TABLE "settings" ADD COLUMN "chatbot_meta_page_id" varchar;
  ALTER TABLE "conversations_messages" ADD CONSTRAINT "conversations_messages_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "conversations_messages_order_idx" ON "conversations_messages" USING btree ("_order");
  CREATE INDEX "conversations_messages_parent_id_idx" ON "conversations_messages" USING btree ("_parent_id");
  CREATE INDEX "conversations_channel_idx" ON "conversations" USING btree ("channel");
  CREATE INDEX "conversations_external_user_id_idx" ON "conversations" USING btree ("external_user_id");
  CREATE INDEX "conversations_customer_idx" ON "conversations" USING btree ("customer_id");
  CREATE INDEX "conversations_status_idx" ON "conversations" USING btree ("status");
  CREATE INDEX "conversations_assigned_to_idx" ON "conversations" USING btree ("assigned_to_id");
  CREATE INDEX "conversations_last_message_at_idx" ON "conversations" USING btree ("last_message_at");
  CREATE INDEX "conversations_updated_at_idx" ON "conversations" USING btree ("updated_at");
  CREATE INDEX "conversations_created_at_idx" ON "conversations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_conversations_fk" FOREIGN KEY ("conversations_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_conversations_id_idx" ON "payload_locked_documents_rels" USING btree ("conversations_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "conversations_messages" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "conversations" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "conversations_messages" CASCADE;
  DROP TABLE "conversations" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_conversations_fk";
  
  DROP INDEX "payload_locked_documents_rels_conversations_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "conversations_id";
  ALTER TABLE "settings" DROP COLUMN "chatbot_messenger_enabled";
  ALTER TABLE "settings" DROP COLUMN "chatbot_instagram_enabled";
  ALTER TABLE "settings" DROP COLUMN "chatbot_tone";
  ALTER TABLE "settings" DROP COLUMN "chatbot_handoff_message";
  ALTER TABLE "settings" DROP COLUMN "chatbot_meta_page_id";
  DROP TYPE "public"."enum_conversations_messages_direction";
  DROP TYPE "public"."enum_conversations_channel";
  DROP TYPE "public"."enum_conversations_status";
  DROP TYPE "public"."enum_settings_chatbot_tone";`)
}
