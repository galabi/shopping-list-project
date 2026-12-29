import { createApi } from "./api.ts";
import { type ListsDb, supabaseListsDb } from "./lists-db.ts";

export type Env = Record<string, string | undefined>;

export function createApiFromEnv(env: Env) {
  let db: ListsDb | undefined;
  return createApi(() => (db ??= supabaseListsDb(need(env, "SUPABASE_URL"), need(env, "SUPABASE_SECRET_KEY"))));
}

function need(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}
