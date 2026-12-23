import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiError, getAdminSession } from "@/lib/require-admin";
import { BODY_LIMITS, BoundedBodyError, readBoundedJson } from "@/lib/zod-schemas";
import { blogPostSchema, slugify, type BlogPostInput } from "@/lib/blog";

export async function readPost(req: NextRequest): Promise<BlogPostInput | Response> {
  let body: unknown;
  try {
    body = await readBoundedJson(req, BODY_LIMITS.blogPost);
  } catch (error) {
    if (error instanceof BoundedBodyError) return apiError(error.code, error.message, 400);
    return apiError("VALIDATION_ERROR", "Invalid JSON body.", 400);
  }
  const parsed = blogPostSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return apiError("VALIDATION_ERROR", `${issue.path.join(".")}: ${issue.message}`, 400);
  }
  if (parsed.data.coverMediaId) {
    const cover = await db.blogMedia.findUnique({ where: { id: parsed.data.coverMediaId }, select: { mime: true } });
    if (!cover?.mime.startsWith("image/")) return apiError("VALIDATION_ERROR", "The cover must be an uploaded image.", 400);
  }
  return parsed.data;
}

/** A readable address that no other post uses. It stays fixed after creation. */
export async function freeSlug(title: string): Promise<string> {
  const base = slugify(title) || "post";
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await db.blogPost.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
}

export async function audit(action: string, summary: string) {
  const session = await getAdminSession();
  await db.auditLog.create({ data: { action, summary, actor: session?.user?.email ?? "admin" } });
}
