import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isProbeDue } from "../src/lib/link-health-schedule.ts";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const now = Date.parse("2026-01-02T00:00:00Z");
const day = 24 * 60 * 60 * 1000;
const target = { id: "a", website: "https://example.org" };
const probe = (checkedAt, website = target.website) => ({ resourceId: "a", website, checkedAt });

test("link probes are due for new, edited or stale URLs only", () => {
  assert.equal(isProbeDue([], [], now, day), false);
  assert.equal(isProbeDue([target], [], now, day), true);
  assert.equal(isProbeDue([target], [probe("2026-01-01T12:00:00Z")], now, day), false);
  assert.equal(isProbeDue([target], [probe("2026-01-01T00:00:00Z")], now, day), true);
  assert.equal(isProbeDue([target], [probe("2026-01-01T12:00:00Z", "https://old.example.org")], now, day), true);
});

test("link health is scheduled server-side and stays admin-only", () => {
  assert.match(read("src/instrumentation.ts"), /startLinkHealthWorker\(\)/);
  assert.match(read("src/app/api/admin/verify-urls/route.ts"), /export async function GET[^}]*requireAdminRateLimited/);
  assert.match(read("src/components/bndr/use-link-status.tsx"), /\(await getSession\(\)\) \? fetchUrlVerification\(\) : null/);
});
