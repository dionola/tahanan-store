import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

import { AI_BUDGET_DDL } from '../search/aiLedger'

/** Monthly AI budget shared by search and the shop assistant (ADR 0016). */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql.raw(AI_BUDGET_DDL))
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP SCHEMA IF EXISTS ai_budget CASCADE;`)
}
