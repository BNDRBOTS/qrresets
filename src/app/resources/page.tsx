import type { Metadata } from "next";
import { ReadingFrame } from "@/components/blog/blog-frame";
import { ResourceSources } from "@/components/bndr/resource-sources";
import { db } from "@/lib/db";
import { citationsFor } from "@/lib/citations";
import { PUBLIC_RESOURCE_WHERE } from "@/lib/public-visibility";
import { CATEGORIES, type Resource } from "@/lib/types";
import evidence from "@/lib/listing-evidence.json";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All listings and sources — ResourceCite™",
  description: "Every published ResourceCite™ listing with its contact details and where the information comes from.",
  alternates: { canonical: "/resources" },
};

export default async function AllListings() {
  const rows = await db.resource.findMany({ where: PUBLIC_RESOURCE_WHERE, orderBy: [{ name: "asc" }] });
  return (
    <ReadingFrame>
      <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">All listings and sources</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {rows.length} published listings. Contact details were checked against a source, mostly by an automated
        check and a few by hand. That is not an endorsement. Confirm details before you rely on them. In an
        emergency, call 911. For a mental health crisis, call or text 988.
      </p>
      <nav aria-label="Categories" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {CATEGORIES.filter((c) => rows.some((r) => r.category === c.slug)).map((category) => (
            <li key={category.slug}>
              <a href={`#${category.slug}`} className="inline-block rounded-full bg-muted px-3 py-1.5 text-xs text-foreground hover:text-primary">
                {category.shortName}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {CATEGORIES.map((category) => {
        const items = rows.filter((row) => row.category === category.slug);
        if (!items.length) return null;
        return (
          <section key={category.slug} id={category.slug} aria-labelledby={`${category.slug}-title`} className="mt-10 scroll-mt-20">
            <h2 id={`${category.slug}-title`} className="text-xl font-bold text-foreground">{category.name}</h2>
            <ul className="mt-4 space-y-3">
              {items.map((row) => (
                <li key={row.id} className="bndr-card rounded-xl p-4 text-sm text-foreground">
                  <h3 className="font-semibold">{row.name}</h3>
                  {row.description ? <p className="mt-1 leading-relaxed text-muted-foreground">{row.description}</p> : null}
                  <ul className="mt-2 space-y-1 break-words">
                    {row.phoneRaw ? <li>Phone: {row.phoneRaw}</li> : null}
                    {row.email ? <li>Email: <a className="underline underline-offset-2" href={`mailto:${row.email}`}>{row.email}</a></li> : null}
                    {row.address ? <li>Address: {row.address}</li> : null}
                  </ul>
                  <ResourceSources
                    resource={{ ...(row as unknown as Resource), citations: citationsFor(row) }}
                    className="mt-2"
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section aria-labelledby="not-published" className="mt-12">
        <h2 id="not-published" className="text-lg font-bold text-foreground">Source entries not listed separately</h2>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          {evidence.notPublished.map((item) => (
            <li key={item.name}>
              <strong className="text-foreground">{item.name}:</strong> {item.reason}
            </li>
          ))}
        </ul>
      </section>
    </ReadingFrame>
  );
}
