// The publication gate, shared by the admin button and the automatic publish
// of records that passed every check.
import { db } from "@/lib/db";
import { createResourceRecordInTransaction } from "@/lib/resource-service";
import { ResourceIngestionError } from "@/lib/resource-ingestion";
import { ORG_VERIFIED, VERIFIER_MIN_VERSION } from "@/lib/verification-core.mjs";

export type PublishOutcome =
  | { ok: true; resourceId: string; name: string; verified: boolean; published: boolean }
  | { ok: false; code: string; message: string; status: number };

function fail(code: string, message: string, status: number): PublishOutcome {
  return { ok: false, code, message, status };
}

function versionAtLeast(actual: string | null, minimum: string): boolean {
  if (!actual) return false;
  const a = actual.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = minimum.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return true;
}

function pick(source: Record<string, unknown> | null, keys: string[]): string {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export async function publishResult(
  id: string,
  actor: string,
  options: { automatic?: boolean; override?: boolean; category?: string } = {},
): Promise<PublishOutcome> {
    const row = await db.verificationResult.findUnique({
      where: { id },
      include: {
        issues: true,
        run: { select: { status: true, verifierVersion: true, error: true } },
      },
    });
    if (!row) return fail("NOT_FOUND", "Verification result not found.", 404);

    if (
      row.checkedAt === null ||
      row.run.status !== "completed" ||
      row.run.error ||
      !versionAtLeast(row.run.verifierVersion, VERIFIER_MIN_VERSION)
    ) {
      return fail(
        "VERIFICATION_INCOMPLETE",
        "This candidate cannot be published until a successful supported verifier run has completed.",
        409,
      );
    }
    if (row.publishState === "published") {
      return fail("ALREADY_PUBLISHED", "This candidate is already published.", 409);
    }
    if (row.publishState === "canonical_match" || row.duplicateKind === "strong") {
      return fail(
        "CANONICAL_MATCH",
        "This candidate matches an existing canonical resource; publishing would duplicate it.",
        409,
      );
    }
    if (row.publishState === "excluded" && !options.override) {
      return fail("EXCLUDED_RECORD", "Excluded records cannot be published.", 409);
    }
    const gateOpen =
      row.publishState === "publish_eligible" ||
      (row.publishState === "held" && row.reviewState === "reviewed");
    if (!gateOpen && !options.override) {
      return fail(
        "PUBLISH_GATE",
        "Only publish-eligible candidates or explicitly reviewed holds can be published.",
        409,
      );
    }
    const unresolvedCritical = row.issues.filter(
      (issue) => issue.severity === "critical" && issue.reviewState === "unresolved",
    );
    if (unresolvedCritical.length && !options.override) {
      return fail(
        "UNRESOLVED_CRITICAL_ISSUES",
        `Resolve ${unresolvedCritical.length} critical issue(s) (accept or dismiss) before publishing.`,
        409,
      );
    }

    // sourceJson holds admin-reviewed edits; candidateJson holds the staged
    // source. Both tolerant shapes are supported: canonical candidate keys
    // (url/location/source) and app/import keys (website/address/sourceNote).
    const source = (row.sourceJson ?? row.candidateJson) as Record<string, unknown> | null;
    const name = pick(source, ["name", "Resource_Name"]) || row.name;
    const category = options.category ?? row.category ?? pick(source, ["category", "Category"]);
    if (!name.trim() || name === "(unnamed record)" || !category.trim()) {
      return fail(
        "SCHEMA_MAPPING_INCOMPLETE",
        "Set the candidate's name and category (via review source edits) before publishing.",
        400,
      );
    }

    // "Verified" is only what the checks themselves established. Dismissing a
    // failed check lets an admin show the card, as an override, not as verified.
    // An override shows the card to the public; it never marks it verified.
    const passed =
      !options.override &&
      row.organizationStatus === ORG_VERIFIED && !row.issues.some((issue) => issue.severity === "critical");
    if (options.automatic && !passed) return fail("PUBLISH_GATE", "Checks did not all pass.", 409);

    const input = {
      name,
      description: pick(source, ["description", "Description_Context"]),
      category: category.trim(),
      phoneRaw: pick(source, ["phone", "Phone"]) || null,
      email: pick(source, ["email", "Email"]) || null,
      website: pick(source, ["url", "website", "URL"]) || null,
      address: pick(source, ["location", "address", "Location"]) || null,
      sourceNote:
        pick(source, ["source", "sourceNote", "Source_Document"]) || "verification-pipeline",
      acronym: pick(source, ["acronym"]) || null,
      subcategory: pick(source, ["subcategory"]) || null,
      tags: pick(source, ["tags"]),
      priority: Number.parseInt(pick(source, ["priority"]), 10) || 0,
      verified: passed,
      published: true,
    } as Parameters<typeof createResourceRecordInTransaction>[1];

    try {
      const created = await db.$transaction(async (tx) => {
        let resource = await createResourceRecordInTransaction(tx, input, actor);
        if (!passed) {
          resource = await tx.resource.update({
            where: { id: resource.id },
            data: { published: true, adminOverride: true },
          });
        }
        await tx.verificationResult.update({
          where: { id },
          data: {
            publishState: "published",
            resourceId: resource.id,
            reviewState: "reviewed",
            resolvedAt: new Date(),
            resolvedBy: actor,
          },
        });
        await tx.auditLog.create({
          data: {
            action: "verification-publish",
            resourceId: resource.id,
            actor,
            summary: `Published verified candidate '${name}' to the directory`,
            details: JSON.stringify({ resultId: id, resourceId: resource.id }),
          },
        });
        return resource;
      });
      return {
        ok: true as const,
        resourceId: created.id,
        name: created.name,
        verified: created.verified,
        published: created.published,
      };
    } catch (error) {
      if (error instanceof ResourceIngestionError) {
        const status = error.code.startsWith("DUPLICATE_") ? 409 : 400;
        return fail(error.code, error.message, status);
      }
      throw error;
    }
}
