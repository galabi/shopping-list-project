import { createApi } from "./api.ts";
import { type Classifier, geminiClassifier } from "./gemini.ts";
import { type ListsDb, supabaseListsDb } from "./lists-db.ts";
import { sortList } from "./sort-list.ts";

export type Env = Record<string, string | undefined>;

export const DEFAULT_MODEL = "gemini-3.6-flash";
/** Below the free quota shown in AI Studio, which differs per account. */
const DEFAULT_DAILY_CALLS = 100;

export function createApiFromEnv(env: Env) {
  let db: ListsDb | undefined;
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  const dailyCalls = Number(env.GEMINI_DAILY_CALLS) || DEFAULT_DAILY_CALLS;
  // Read only when sorting, so the list keeps working when the key is missing.
  const classify: Classifier = async (names) => geminiClassifier({ key: need(env, "GEMINI_API_KEY"), model })(names);
  return createApi(
    () => (db ??= supabaseListsDb(need(env, "SUPABASE_URL"), need(env, "SUPABASE_SECRET_KEY"))),
    (lists, listId) => sortList(lists, classify, model, dailyCalls, listId),
  );
}

function need(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}
