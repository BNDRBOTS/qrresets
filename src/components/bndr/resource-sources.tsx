"use client";

import { citationsFor } from "@/lib/citations";
import type { Resource } from "@/lib/types";

/** The sources of a listing, as links the reader can check. */
export function ResourceSources({ resource, className }: { resource: Resource; className?: string }) {
  const sources = resource.citations ?? citationsFor(resource);
  if (!sources.length) return null;
  return (
    <p className={`text-[11px] leading-relaxed text-muted-foreground ${className ?? ""}`} data-testid="resource-sources">
      {sources.length > 1 ? "Sources: " : "Source: "}
      {sources.map((source, index) => (
        <span key={source.url}>
          {index > 0 ? "; " : null}
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className="inline-block min-h-6 break-all py-1 underline underline-offset-2 hover:text-primary"
          >
            {source.label}
          </a>
          {source.checked ? ` (checked ${source.checked})` : null}
        </span>
      ))}
    </p>
  );
}
