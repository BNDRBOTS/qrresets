import { z } from "zod";

/** Built-in font stacks: nothing is downloaded, and the choice is saved with the post. */
export const BLOG_FONTS = {
  sans: { label: "Sans", stack: "var(--font-sans)" },
  serif: { label: "Serif", stack: 'ui-serif, Georgia, Cambria, "Times New Roman", serif' },
  rounded: { label: "Rounded", stack: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Manrope, system-ui, sans-serif' },
  mono: { label: "Mono", stack: "var(--font-mono)" },
} as const;

/** Accent colors; each has a day and night value that stays readable (globals.css). */
export const BLOG_ACCENTS = {
  brand: "Brand",
  plum: "Plum",
  teal: "Teal",
  amber: "Amber",
  blue: "Blue",
} as const;

export type BlogFont = keyof typeof BLOG_FONTS;
export type BlogAccent = keyof typeof BLOG_ACCENTS;

export const MEDIA_LIMIT = 3 * 1024 * 1024;

/** The file type is read from its bytes, never from the name the uploader gave. */
export function sniffMedia(bytes: Uint8Array): { mime: string; image: boolean } | null {
  const starts = (...sig: number[]) => sig.every((value, i) => bytes[i] === value);
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: "image/png", image: true };
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", image: true };
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return { mime: "image/gif", image: true };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", image: true };
  if (ascii(0, 5) === "%PDF-") return { mime: "application/pdf", image: false };
  return null;
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

export function readingMinutes(markdown: string): number {
  return Math.max(1, Math.round(markdown.split(/\s+/).filter(Boolean).length / 220));
}

export function excerpt(markdown: string, length = 180): string {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > length ? `${text.slice(0, length).replace(/\s+\S*$/, "")}…` : text;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export const blogPostSchema = z.object({
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(300).default(""),
  body: z.string().trim().min(1).max(100_000),
  coverMediaId: z.string().max(40).nullable().default(null),
  accent: z.enum(["brand", "plum", "teal", "amber", "blue"]).default("brand"),
  font: z.enum(["sans", "serif", "rounded", "mono"]).default("sans"),
  tags: z.string().trim().max(200).default(""),
  status: z.enum(["draft", "published"]).default("draft"),
});

export type BlogPostInput = z.infer<typeof blogPostSchema>;
