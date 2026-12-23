import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evidenceUpdate } from "../src/lib/listing-evidence.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const evidence = JSON.parse(read("src/lib/listing-evidence.json"));
const dataset = JSON.parse(read("prisma/verified-resources.json")).resources;

test("every never-verified listing is either published with evidence or explained", () => {
  const hidden = dataset.filter((row) => !row.verified).map((row) => row.name);
  const handled = new Set([...evidence.entries, ...evidence.notPublished].map((item) => item.name));
  assert.deepEqual(hidden.filter((name) => !handled.has(name)), []);
  for (const entry of evidence.entries) {
    const row = dataset.find((item) => item.id === entry.id);
    assert.equal(row?.name, entry.name);
    assert.ok(entry.sources.every((source) => source.url.startsWith("https://")), entry.name);
    const update = evidenceUpdate(entry, row, row);
    if (!row.verified) assert.equal(update?.verified, true, entry.name);
  }
});

test("evidence never overwrites an administrator's values", () => {
  const entry = evidence.entries.find((item) => item.name === "National Center for PTSD");
  const row = { ...dataset.find((item) => item.id === entry.id), phoneRaw: "(111) 111-1111", verified: true };
  const update = evidenceUpdate(entry, row, dataset.find((item) => item.id === entry.id)) ?? {};
  assert.equal(update.phoneRaw, undefined);
  assert.equal(update.verified, undefined);
});

test("blog writes are admin-only and drafts stay private", () => {
  for (const path of ["route.ts", "[id]/route.ts", "media/route.ts"]) {
    const source = read(`src/app/api/admin/blog/${path}`);
    const handlers = source.match(/export async function (GET|POST|PATCH|DELETE)/g).length;
    assert.equal(source.match(/await requireAdminRateLimited/g).length, handlers, path);
  }
  for (const path of ["page.tsx", "[slug]/page.tsx", "rss.xml/route.ts"]) {
    assert.match(read(`src/app/blog/${path}`), /status: "published"/, path);
  }
  assert.doesNotMatch(read("src/components/blog/markdown.tsx"), /rehype-raw|dangerouslySetInnerHTML/);
});

test("new tables exist in every schema and keep row level security", () => {
  for (const path of ["prisma/schema.prisma", "prisma/sqlite/schema.prisma", "prisma/postgres/schema.prisma"]) {
    assert.match(read(path), /model BlogPost[\s\S]*model BlogMedia/, path);
  }
  for (const path of ["supabase/schema.sql", "prisma/postgres/migrations/20261223120000_blog/migration.sql"]) {
    assert.match(read(path), /ALTER TABLE "BlogPost" ENABLE ROW LEVEL SECURITY/, path);
  }
});
