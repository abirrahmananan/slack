import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const setupSql = await readFile(new URL("../supabase/setup.sql", import.meta.url), "utf8");

test("Meta CAPI setup stores delivery responses for new and existing projects", () => {
  assert.match(
    setupSql,
    /create table if not exists public\.meta_capi_events \([\s\S]*?\bresponse jsonb\b[\s\S]*?\);/,
  );
  assert.match(
    setupSql,
    /alter table public\.meta_capi_events\s+add column if not exists response jsonb;/,
  );
});
