import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const media = await db.blogMedia.findUnique({ where: { id: (await params).id } });
  if (!media) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(media.data), {
    headers: {
      "Content-Type": media.mime,
      "Content-Length": String(media.size),
      // Images display in place; documents download.
      "Content-Disposition": `${media.mime.startsWith("image/") ? "inline" : "attachment"}; filename="${media.filename.replace(/[^\w.-]+/g, "_")}"`,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
