// Per-card override: show a card that has not passed verification, or stop
// showing it. It never changes the card's content or its verified mark.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getAdminSession, requireAdminRateLimited, apiError } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ override: z.boolean() }).strict();

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.overrideToggle);
  if (blocked) return blocked;
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "Send { override: true | false }.", 400);
    const actor = (await getAdminSession())?.user?.email;
    if (!actor) return apiError("UNAUTHORIZED", "Authentication required.", 401);
    const { id } = await params;
    const { override } = parsed.data;
    const updated = await db.$transaction(async (tx) => {
      const existing = await tx.resource.findUnique({ where: { id } });
      if (!existing) return null;
      const row = await tx.resource.update({
        where: { id },
        data: { adminOverride: override, ...(override ? { published: true } : {}) },
      });
      await tx.auditLog.create({
        data: {
          action: "override-toggle",
          resourceId: id,
          actor,
          summary: `${override ? "Turned on" : "Turned off"} the unverified-display override: ${existing.name}`,
          details: JSON.stringify({ before: existing.adminOverride, after: override }),
        },
      });
      return row;
    });
    if (!updated) return apiError("NOT_FOUND", "Resource not found.", 404);
    return NextResponse.json({ ok: true, id, override: updated.adminOverride, published: updated.published });
  } catch (error) {
    console.error("[api/admin/resources/:id/override POST]", error);
    return apiError("INTERNAL", "Failed to change the override.", 500);
  }
}
