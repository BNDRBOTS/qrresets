import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, requireAdminRateLimited } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { audit, freeSlug, readPost } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.adminRead);
  if (blocked) return blocked;
  try {
    return NextResponse.json({ posts: await db.blogPost.findMany({ orderBy: { updatedAt: "desc" }, take: 500 }) });
  } catch (error) {
    console.error("[api/admin/blog GET]", error);
    return apiError("INTERNAL", "Failed to load posts.", 500);
  }
}

export async function POST(req: NextRequest) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;
  try {
    const input = await readPost(req);
    if (input instanceof Response) return input;
    const post = await db.blogPost.create({
      data: { ...input, slug: await freeSlug(input.title), publishedAt: input.status === "published" ? new Date() : null },
    });
    await audit("blog-create", `Created blog post "${post.title}" (${post.status})`);
    return NextResponse.json({ post }, { status: 201 });
  } catch (error) {
    console.error("[api/admin/blog POST]", error);
    return apiError("INTERNAL", "Failed to save the post.", 500);
  }
}
