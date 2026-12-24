import evidence from "@/lib/listing-evidence.json";

export interface Citation {
  label: string;
  url: string;
  /** Date the source was read, only when it actually was. */
  checked?: string;
}

const BY_ID = new Map(evidence.entries.map((entry) => [entry.id, entry]));

function webUrl(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

/** Where a listing's information comes from. Never invents a date. */
export function citationsFor(resource: { id: string; website: string | null }): Citation[] {
  const entry = BY_ID.get(resource.id);
  const citations: Citation[] = (entry?.sources ?? []).map((source) => ({
    ...source,
    ...(entry?.checked ? { checked: entry.checked } : {}),
  }));
  const site = webUrl(resource.website);
  const cited = new Set(citations.map((c) => webUrl(c.url)?.hostname.replace(/^www\./, "")));
  if (site && !cited.has(site.hostname.replace(/^www\./, ""))) {
    citations.push({ label: site.hostname.replace(/^www\./, ""), url: site.href });
  }
  return citations;
}
