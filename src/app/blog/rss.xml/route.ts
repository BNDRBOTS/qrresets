import { excerpt } from "@/lib/blog";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const xml = (value: string) =>
  value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET() {
  const posts = await db.blogPost.findMany({ where: { status: "published" }, orderBy: { publishedAt: "desc" }, take: 50 });
  const items = posts
    .map((post) => {
      const link = `${siteUrl()}/blog/${post.slug}`;
      return `<item><title>${xml(post.title)}</title><link>${link}</link><guid>${link}</guid><pubDate>${post.publishedAt?.toUTCString()}</pubDate><description>${xml(post.subtitle || excerpt(post.body))}</description></item>`;
    })
    .join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>BNDR LLC Blog</title><link>${siteUrl()}/blog</link><description>Updates from BNDR LLC</description>${items}</channel></rss>`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
