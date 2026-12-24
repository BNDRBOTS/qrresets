import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const posts = await db.blogPost.findMany({
    where: { status: "published" },
    select: { slug: true, updatedAt: true },
    take: 5000,
  });
  return [
    ...["/", "/resources", "/qr-resets", "/blog"].map((path) => ({ url: `${base}${path}` })),
    ...posts.map((post) => ({ url: `${base}/blog/${post.slug}`, lastModified: post.updatedAt })),
  ];
}
