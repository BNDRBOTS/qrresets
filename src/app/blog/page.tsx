import type { Metadata } from "next";
import Link from "next/link";
import { ReadingFrame } from "@/components/blog/blog-frame";
import { excerpt, formatDate, readingMinutes } from "@/lib/blog";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Blog — BNDR LLC",
  description: "Updates from BNDR LLC about ResourceCite™ and QR Resets™.",
  alternates: { canonical: "/blog", types: { "application/rss+xml": "/blog/rss.xml" } },
};

export default async function BlogIndex() {
  const posts = await db.blogPost.findMany({ where: { status: "published" }, orderBy: { publishedAt: "desc" }, take: 200 });
  return (
    <ReadingFrame>
      <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Blog</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Updates from BNDR LLC. <a className="text-primary underline underline-offset-2" href="/blog/rss.xml">RSS feed</a>
      </p>
      {posts.length === 0 ? (
        <p className="bndr-card mt-8 rounded-2xl p-6 text-sm text-foreground">No posts have been published yet.</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {posts.map((post) => (
            <li key={post.id} data-accent={post.accent}>
              <article className="bndr-card rounded-2xl">
                <Link href={`/blog/${post.slug}`} className="block rounded-2xl p-5 sm:p-6">
                  {post.coverMediaId ? (
                    <img src={`/blog/media/${post.coverMediaId}`} alt="" loading="lazy" className="mb-4 aspect-[2/1] w-full rounded-xl object-cover" />
                  ) : null}
                  <h2 className="text-xl font-bold leading-snug text-foreground sm:text-2xl">{post.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{post.subtitle || excerpt(post.body)}</p>
                  <p className="mt-3 text-xs font-medium text-[color:var(--post-accent)]">
                    {post.publishedAt ? formatDate(post.publishedAt) : null} · {readingMinutes(post.body)} min read
                  </p>
                </Link>
              </article>
            </li>
          ))}
        </ul>
      )}
    </ReadingFrame>
  );
}
