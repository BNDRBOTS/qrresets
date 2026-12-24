import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReadingFrame } from "@/components/blog/blog-frame";
import { Markdown } from "@/components/blog/markdown";
import { ShareButton } from "@/components/blog/share-button";
import { BLOG_FONTS, excerpt, formatDate, readingMinutes, type BlogFont } from "@/lib/blog";
import { db } from "@/lib/db";
import { jsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

const load = cache((slug: string) => db.blogPost.findFirst({ where: { slug, status: "published" } }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = await load((await params).slug);
  if (!post) return { title: "Post not found", robots: { index: false } };
  const description = post.subtitle || excerpt(post.body, 155);
  return {
    title: `${post.title} — BNDR LLC`,
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.publishedAt?.toISOString(),
      images: post.coverMediaId ? [`/blog/media/${post.coverMediaId}`] : ["/bndr-logo.png"],
    },
  };
}

export default async function BlogArticle({ params }: { params: Promise<{ slug: string }> }) {
  const post = await load((await params).slug);
  if (!post) notFound();
  const font = BLOG_FONTS[(post.font in BLOG_FONTS ? post.font : "sans") as BlogFont];
  return (
    <ReadingFrame>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd({
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            headline: post.title,
            datePublished: post.publishedAt?.toISOString(),
            dateModified: post.updatedAt.toISOString(),
            author: { "@type": "Organization", name: "BNDR LLC" },
          }),
        }}
      />
      <article data-accent={post.accent} style={{ fontFamily: font.stack }}>
        <Link href="/blog" className="text-sm font-medium text-[color:var(--post-accent)]">← All posts</Link>
        <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">{post.title}</h1>
        {post.subtitle ? <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{post.subtitle}</p> : null}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            BNDR LLC · {post.publishedAt ? formatDate(post.publishedAt) : null} · {readingMinutes(post.body)} min read
          </p>
          <ShareButton title={post.title} />
        </div>
        {post.coverMediaId ? (
          <img src={`/blog/media/${post.coverMediaId}`} alt="" className="mt-6 w-full rounded-2xl" />
        ) : null}
        <div className="mt-8 text-base sm:text-lg">
          <Markdown>{post.body}</Markdown>
        </div>
        {post.tags ? (
          <ul aria-label="Tags" className="mt-8 flex flex-wrap gap-2">
            {post.tags.split(",").map((tag) => tag.trim()).filter(Boolean).map((tag) => (
              <li key={tag} className="rounded-full bg-muted px-3 py-1 text-xs text-foreground">{tag}</li>
            ))}
          </ul>
        ) : null}
      </article>
    </ReadingFrame>
  );
}
