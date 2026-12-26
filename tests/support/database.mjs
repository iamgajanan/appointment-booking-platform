// Applies the repository's real migrations to an in-process Postgres, so tests
// exercise the actual triggers, constraints and row-level security policies.
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const migrationsDirectory = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

// Supabase provides the roles and auth schema. The two functions belong to other
// apps in the shared Supabase project, but one of our migrations alters them.
const PLATFORM_SQL = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text unique,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function public.touch_test_suite_updated_at() returns trigger language plpgsql
    as $$ begin return new; end $$;
  create function public.create_workspace_project(text, text) returns void language sql as $$ $$;
`;

// The live businesses table has these columns, but no migration here creates them.
const SHARED_PROJECT_SQL = `
  alter table public.businesses
    add column business_id text,
    add column business_name text,
    add column calendar_id text;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant all on all tables in schema public to anon, authenticated, service_role;
`;

export async function createTestDatabase() {
  const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await db.exec(PLATFORM_SQL);
  const files = (await readdir(migrationsDirectory)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    try {
      await db.exec(await readFile(`${migrationsDirectory}${file}`, "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${error.message}`, { cause: error });
    }
  }
  await db.exec(SHARED_PROJECT_SQL);
  return db;
}

/** Runs a query the way Supabase does for a request: as a role, with the user's id. */
export function queryAs(db, { role, userId = "" }, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    return tx.query(sql, params);
  });
}
