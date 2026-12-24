// Scheduled server-side link-health probing. Every resource website is checked
// for reachability, HTTP status and latency, and the results are persisted for
// the admin Link Audit. Nothing here is exposed to public visitors.

import { db } from "@/lib/db";
import { isProbeDue } from "@/lib/link-health-schedule";
import { verifyUrls } from "@/lib/url-verify";
import {
  getLatestUrlVerificationReport,
  saveUrlVerificationReport,
} from "@/lib/url-verification-store";

const HOUR_MS = 60 * 60 * 1000;
const TICK_MS = 15 * 60 * 1000;
const STARTUP_DELAY_MS = 30 * 1000;
const PROBE_CONCURRENCY = 8;

function intervalMs(): number {
  const hours = Number(process.env.LINK_HEALTH_INTERVAL_HOURS);
  return (Number.isFinite(hours) && hours >= 1 ? hours : 24) * HOUR_MS;
}

async function runIfDue(): Promise<void> {
  const rows = await db.resource.findMany({
    where: { website: { not: null } },
    select: { id: true, name: true, website: true },
  });
  const targets = rows.flatMap((row) =>
    row.website ? [{ id: row.id, name: row.name, website: row.website }] : [],
  );
  const prior = await getLatestUrlVerificationReport();
  if (!isProbeDue(targets, prior.results, Date.now(), intervalMs())) return;

  const report = await verifyUrls(targets, PROBE_CONCURRENCY);
  // A resource deleted while probing would violate the result's foreign key.
  const remaining = new Set(
    (await db.resource.findMany({ select: { id: true } })).map((row) => row.id),
  );
  await saveUrlVerificationReport({
    ...report,
    results: report.results.filter((result) => remaining.has(result.resourceId)),
  });
  await db.auditLog.create({
    data: {
      action: "url-verify",
      actor: "system",
      summary: `Scheduled link check: ${report.total} URL(s) checked; ${report.verified} live`,
      details: JSON.stringify({ byStatus: report.byStatus, durationMs: report.durationMs }),
    },
  });
}

const globalState = globalThis as unknown as { bndrLinkHealthStarted?: boolean };

export function startLinkHealthWorker(): void {
  if (process.env.LINK_HEALTH_DISABLED === "1" || globalState.bndrLinkHealthStarted) return;
  globalState.bndrLinkHealthStarted = true;

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await runIfDue();
    } catch (error) {
      console.error("[link-health] scheduled check failed", error);
    } finally {
      busy = false;
    }
  };
  setTimeout(() => void tick(), STARTUP_DELAY_MS).unref();
  setInterval(() => void tick(), TICK_MS).unref();
}
