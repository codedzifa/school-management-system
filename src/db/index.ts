/**
 * Database access.
 *
 *  - `platformDb`: owner connection. Use ONLY for platform concerns (auth
 *    lookups, school registration, Super Admin). It bypasses tenant RLS.
 *  - `withTenant(schoolId, fn)`: runs `fn` inside a transaction on the
 *    restricted `sms_app` connection with `app.school_id` set, so PostgreSQL
 *    row-level security confines every statement to that school.
 */
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Db = NodePgDatabase<Schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

type Pools = { owner: Pool; app: Pool; ownerDb: Db; appDb: Db };

const globalForDb = globalThis as unknown as { __smsPools?: Pools };

function createPools(): Pools {
  const ownerUrl = process.env.DATABASE_URL;
  const appUrl = process.env.DATABASE_URL_APP;
  if (!ownerUrl || !appUrl) {
    throw new Error("DATABASE_URL and DATABASE_URL_APP must be set (see .env.example)");
  }
  const owner = new Pool({ connectionString: ownerUrl, max: 5 });
  const app = new Pool({ connectionString: appUrl, max: 15 });
  return { owner, app, ownerDb: drizzle(owner, { schema }), appDb: drizzle(app, { schema }) };
}

function pools(): Pools {
  if (!globalForDb.__smsPools) globalForDb.__smsPools = createPools();
  return globalForDb.__smsPools;
}

/** Owner connection (bypasses RLS). Platform-level code only. */
export const platformDb = new Proxy({} as Db, {
  get: (_t, prop) => Reflect.get(pools().ownerDb, prop),
});

export type TenantContext = { schoolId: string; userId?: string | null };

/** Run work for one school with database-enforced tenant isolation. */
export async function withTenant<T>(ctx: TenantContext | string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const { schoolId, userId } = typeof ctx === "string" ? { schoolId: ctx, userId: null } : ctx;
  if (!/^[0-9a-f-]{36}$/i.test(schoolId)) throw new Error("Invalid tenant id");
  return pools().appDb.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.school_id', ${schoolId}, true), set_config('app.user_id', ${userId ?? ""}, true)`);
    return fn(tx);
  });
}

export async function closeDb() {
  if (globalForDb.__smsPools) {
    await globalForDb.__smsPools.owner.end();
    await globalForDb.__smsPools.app.end();
    globalForDb.__smsPools = undefined;
  }
}

export { schema };
