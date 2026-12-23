import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Markdown to React. Raw HTML is never rendered and unsafe link protocols are
 * removed by react-markdown. Used by both the public post and the editor preview.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="bndr-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: label }) => (
            <a href={href} rel="noopener noreferrer" {...(href?.startsWith("http") ? { target: "_blank" } : {})}>
              {label}
            </a>
          ),
          // Uploaded and remote images share one responsive treatment.
          img: ({ src, alt }) => <img src={typeof src === "string" ? src : undefined} alt={alt ?? ""} loading="lazy" />,
          h1: ({ children: heading }) => <h2>{heading}</h2>,
          table: ({ children: rows }) => (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
              <table>{rows}</table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
