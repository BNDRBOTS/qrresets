// BNDR. API - publication gate.
// Publishing appends a new canonical resource from an evidence-qualified
// candidate. Gates enforce: no duplicates of canonical rows, no excluded
// records, review required for holds, and no unresolved critical issues.
// Records that pass every check are also published when their run completes.

import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, requireAdminRateLimited, apiError } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { publishResult } from "@/lib/publish-result";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;

  try {
    const { id } = await context.params;
    const session = await getAdminSession();
    const actor = session?.user?.email;
    if (!actor) return apiError("UNAUTHORIZED", "Authentication required.", 401);

    const body = (await req.json().catch(() => null)) as { override?: unknown; category?: unknown } | null;
    const outcome = await publishResult(id, actor, {
      override: body?.override === true,
      category: typeof body?.category === "string" && body.category ? body.category : undefined,
    });
    if (!outcome.ok) return apiError(outcome.code, outcome.message, outcome.status);
    return NextResponse.json(outcome);
  } catch (error) {
    console.error("[api/admin/verification/results/[id]/publish POST]", error);
    return apiError("INTERNAL", "Failed to publish verification result.", 500);
  }
}
