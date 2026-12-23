import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, requireAdminRateLimited } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { audit, readPost } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Context) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;
  try {
    const existing = await db.blogPost.findUnique({ where: { id: (await params).id } });
    if (!existing) return apiError("NOT_FOUND", "Post not found.", 404);
    const input = await readPost(req);
    if (input instanceof Response) return input;
    const post = await db.blogPost.update({
      where: { id: existing.id },
      data: { ...input, publishedAt: input.status === "published" ? (existing.publishedAt ?? new Date()) : existing.publishedAt },
    });
    await audit("blog-update", `Updated blog post "${post.title}" (${post.status})`);
    return NextResponse.json({ post });
  } catch (error) {
    console.error("[api/admin/blog PATCH]", error);
    return apiError("INTERNAL", "Failed to save the post.", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;
  try {
    const existing = await db.blogPost.findUnique({ where: { id: (await params).id } });
    if (!existing) return apiError("NOT_FOUND", "Post not found.", 404);
    await db.blogPost.delete({ where: { id: existing.id } });
    await audit("blog-delete", `Deleted blog post "${existing.title}"`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/blog DELETE]", error);
    return apiError("INTERNAL", "Failed to delete the post.", 500);
  }
}
