/**
 * Integration tests run against a throwaway database (sms_test): drop it,
 * apply the real migrations (including the RLS policies), then load the demo
 * seed. Unit tests don't need it but it is cheap enough to run every time.
 */
import { execSync } from "node:child_process";
import { Client } from "pg";

export default async function setup() {
  const owner = process.env.TEST_DATABASE_URL ?? "postgres://sms_owner:sms_owner_pw@localhost:5432/sms_test";
  const app = process.env.TEST_DATABASE_URL_APP ?? "postgres://sms_app:sms_app_pw@localhost:5432/sms_test";
  if (process.env.SKIP_DB_TESTS) return;
  const c = new Client({ connectionString: owner });
  await c.connect();
  await c.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await c.end();
  const env = { ...process.env, DATABASE_URL: owner, DATABASE_URL_APP: app, STORAGE_DIR: "/tmp/sms-test-storage" };
  execSync("npx drizzle-kit migrate", { env, stdio: "pipe" });
  execSync("npx tsx scripts/seed.ts", { env, stdio: "pipe" });
}
