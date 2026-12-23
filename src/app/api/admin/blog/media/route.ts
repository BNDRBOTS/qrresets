import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, requireAdminRateLimited } from "@/lib/require-admin";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { MEDIA_LIMIT, sniffMedia } from "@/lib/blog";
import { audit } from "@/lib/blog-admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const blocked = await requireAdminRateLimited(req, RATE_LIMITS.resourceMutation);
  if (blocked) return blocked;
  const declared = Number(req.headers.get("content-length"));
  // The multipart envelope adds a little to the file itself.
  if (!declared || declared > MEDIA_LIMIT + 64 * 1024) return apiError("TOO_LARGE", "Files can be up to 3 MB.", 413);
  try {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File) || file.size === 0) return apiError("VALIDATION_ERROR", "Choose a file.", 400);
    if (file.size > MEDIA_LIMIT) return apiError("TOO_LARGE", "Files can be up to 3 MB.", 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffMedia(bytes);
    if (!type) return apiError("VALIDATION_ERROR", "Only PNG, JPEG, GIF, WebP and PDF files are accepted.", 415);
    const media = await db.blogMedia.create({
      data: { filename: file.name.slice(0, 120) || "upload", mime: type.mime, size: bytes.length, data: bytes },
      select: { id: true, filename: true, mime: true },
    });
    await audit("blog-upload", `Uploaded ${media.filename}`);
    return NextResponse.json({ media: { ...media, url: `/blog/media/${media.id}`, image: type.image } }, { status: 201 });
  } catch (error) {
    console.error("[api/admin/blog/media POST]", error);
    return apiError("INTERNAL", "Upload failed.", 500);
  }
}
