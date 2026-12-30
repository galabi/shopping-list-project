import { announcer } from "./announce.ts";
import { createApi } from "./api.ts";
import { geminiClassifier } from "./gemini.ts";
import { type ListsDb, supabaseListsDb } from "./lists-db.ts";
import { sortList } from "./sort-list.ts";

export type Env = Record<string, string | undefined>;

export const DEFAULT_MODEL = "gemini-3.6-flash";
/** Below the free quota shown in AI Studio, which differs per account. */
const DEFAULT_DAILY_CALLS = 100;

export function createApiFromEnv(env: Env) {
  let db: ListsDb | undefined;
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  return createApi({
    getDb: () => (db ??= supabaseListsDb(need(env, "SUPABASE_URL"), need(env, "SUPABASE_SECRET_KEY"))),
    // Settings are read before a call is counted, and only when sorting, so the list works without them.
    sort: async (lists, listId, again) => {
      const classify = geminiClassifier({ key: need(env, "GEMINI_API_KEY"), model });
      return sortList(lists, classify, model, readDailyCalls(env.GEMINI_DAILY_CALLS), listId, again);
    },
    announce: async (listId, page) =>
      announcer(need(env, "SUPABASE_URL"), need(env, "SUPABASE_SECRET_KEY"))(listId, page),
  });
}

/** 0 turns sorting off. A value that is not a whole number is refused, not replaced by a guess. */
export function readDailyCalls(value: string | undefined): number {
  if (!value) return DEFAULT_DAILY_CALLS;
  if (!/^\d+$/.test(value)) throw new Error("GEMINI_DAILY_CALLS must be a whole number, 0 or more.");
  return Number(value);
}

function need(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}
