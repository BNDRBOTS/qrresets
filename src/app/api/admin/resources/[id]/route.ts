// BNDR. API — authenticated admin single-resource operations.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminSession, requireAdminRateLimited, apiError } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";
import {
  resourceUpdateSchema,
  readBoundedJson,
  BODY_LIMITS,
  BoundedBodyError,
} from "@/lib/zod-schemas";
import {
  deleteResourceRecord,
  ResourceNotFoundError,
  updateResourceRecord,
} from "@/lib/resource-service";
import { verifyExistingResources } from "@/lib/verification-pipeline";
import { toResourceShape } from "../../../resources/route";
import { ResourceIngestionError } from "@/lib/resource-ingestion";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.adminRead);
  if (blocked) return blocked;

  try {
    const { id } = await params;
    const row = await db.resource.findUnique({ where: { id } });
    if (!row) return apiError("NOT_FOUND", "Resource not found.", 404);
    return NextResponse.json(toResourceShape(row));
  } catch (error) {
    console.error("[api/admin/resources/:id GET]", error);
    return apiError("INTERNAL", "Failed to fetch resource.", 500);
  }
}

export async function PUT(req: NextRequest, { params }: RouteContext) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;

  try {
    let body: unknown;
    try {
      body = await readBoundedJson(req, BODY_LIMITS.resourceMutation);
    } catch (error) {
      if (error instanceof BoundedBodyError) {
        return apiError(error.code, error.message, 400);
      }
      throw error;
    }

    const parsed = resourceUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid update input.",
        400,
      );
    }

    const { id } = await params;
    const session = await getAdminSession();
    const actor = session?.user?.email;
    if (!actor) return apiError("UNAUTHORIZED", "Authentication required.", 401);
    // Only the verification checks can mark a card verified. Changing what a
    // visitor would use withdraws the mark and queues a new check.
    const before = await db.resource.findUnique({ where: { id } });
    const { verified: _ignored, ...patch } = parsed.data;
    let updated = await updateResourceRecord(id, patch, actor);
    const changed = before !== null && (["name", "website", "email", "phoneRaw"] as const).some(
      (key) => (before[key] ?? "") !== (updated[key] ?? ""),
    );
    if (changed) {
      updated = await db.resource.update({ where: { id }, data: { verified: false } });
      // The save stands even if the check cannot be queued; the card stays
      // unverified and therefore listed in the dashboard warnings.
      await verifyExistingResources({ actor, resourceIds: [id], origin: "resource-edited" })
        .catch((error) => console.error("[api/admin/resources/:id PUT] could not queue verification", error));
    }
    return NextResponse.json(toResourceShape(updated));
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      return apiError("NOT_FOUND", "Resource not found.", 404);
    }
    if (error instanceof ResourceIngestionError) {
      return apiError(error.code, error.message, error.code === "DUPLICATE_RESOURCE" ? 409 : 400);
    }
    console.error("[api/admin/resources/:id PUT]", error);
    return apiError("INTERNAL", "Failed to update resource.", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;

  try {
    const { id } = await params;
    const session = await getAdminSession();
    const actor = session?.user?.email;
    if (!actor) return apiError("UNAUTHORIZED", "Authentication required.", 401);
    const deleted = await deleteResourceRecord(id, actor);
    return NextResponse.json({
      ok: true,
      id,
      snapshotId: deleted.snapshotId,
      snapshotHash: deleted.snapshotHash,
      snapshotRowCount: deleted.snapshotRowCount,
    });
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      return apiError("NOT_FOUND", "Resource not found.", 404);
    }
    console.error("[api/admin/resources/:id DELETE]", error);
    return apiError("INTERNAL", "Failed to delete resource.", 500);
  }
}
