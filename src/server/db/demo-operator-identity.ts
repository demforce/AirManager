import { demoDatabase, emailStageDatabase } from '@/lib/private-demo-database.mjs';
import type { Prisma } from '@/generated/prisma/client';

export class DemoIdentityMismatch extends Error {}

/** Checks the actual PostgreSQL database, marker and grants, independently of the URL. */
export async function assertDemoOperator(tx: Prisma.TransactionClient, expectedDatabase: 'airmanager_demo' | 'airmanager_email_stage' | 'airmanager_test' | 'airmanager_e2e') {
  const stage = expectedDatabase === emailStageDatabase.name;
  const profile = stage ? emailStageDatabase : demoDatabase;
  const identity = await tx.$queryRaw<{ db: string; role: string; marker: string | null; elevated: boolean }[]>`
      SELECT current_database() AS db, current_user::text AS role,
        shobj_description(oid, 'pg_database') AS marker,
        (has_database_privilege(current_database(), 'CREATE') OR has_schema_privilege('public', 'CREATE')
         OR has_table_privilege('"_prisma_migrations"', 'INSERT,UPDATE,DELETE,TRUNCATE')
         OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolcreaterole OR rolcreatedb
           OR (${stage}::boolean AND (rolreplication OR rolbypassrls OR EXISTS (SELECT FROM pg_auth_members WHERE member = pg_roles.oid))))))
        AS elevated FROM pg_database WHERE datname = current_database()`;
  if (identity[0]?.db !== expectedDatabase || identity[0].role !== profile.role ||
        identity[0].elevated || identity[0].marker !== profile.marker)
    throw new DemoIdentityMismatch('Disposable database identity or operator marker mismatch.');
}
