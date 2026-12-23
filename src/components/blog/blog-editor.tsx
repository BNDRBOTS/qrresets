"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bold, Code, Heading2, Italic, Link2, List, ListOrdered, Paperclip, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/bndr/theme-toggle";
import { BLOG_ACCENTS, BLOG_FONTS, type BlogAccent, type BlogFont, type BlogPostInput } from "@/lib/blog";
import { Markdown } from "./markdown";

type Post = BlogPostInput & { id: string; slug: string };

const EMPTY: BlogPostInput = { title: "", subtitle: "", body: "", coverMediaId: null, accent: "brand", font: "sans", tags: "", status: "draft" };

const TOOLS = [
  { label: "Bold", icon: Bold, before: "**", after: "**" },
  { label: "Italic", icon: Italic, before: "_", after: "_" },
  { label: "Heading", icon: Heading2, before: "\n## ", after: "" },
  { label: "Link", icon: Link2, before: "[", after: "](https://)" },
  { label: "Quote", icon: Quote, before: "\n> ", after: "" },
  { label: "Bulleted list", icon: List, before: "\n- ", after: "" },
  { label: "Numbered list", icon: ListOrdered, before: "\n1. ", after: "" },
  { label: "Code", icon: Code, before: "`", after: "`" },
];

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error?.message ?? `Request failed (${res.status})`);
  return payload as T;
}

export function BlogEditor() {
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["admin-blog"], queryFn: () => request<{ posts: Post[] }>("/api/admin/blog") });
  const [id, setId] = useState<string | null>(null);
  const [form, setForm] = useState<BlogPostInput>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const set = <K extends keyof BlogPostInput>(key: K, value: BlogPostInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
  };

  const open = (post: Post | null) => {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setId(post?.id ?? null);
    setForm(post ? { ...EMPTY, ...post, subtitle: post.subtitle ?? "" } : EMPTY);
    setDirty(false);
  };

  const save = useMutation({
    mutationFn: (status: "draft" | "published") =>
      request<{ post: Post }>(id ? `/api/admin/blog/${id}` : "/api/admin/blog", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, status }),
      }),
    onSuccess: async ({ post }) => {
      setId(post.id);
      setForm((current) => ({ ...current, status: post.status }));
      setDirty(false);
      await client.invalidateQueries({ queryKey: ["admin-blog"] });
      toast.success(post.status === "published" ? "Published" : "Draft saved");
    },
    onError: (failure: Error) => toast.error("Not saved", { description: failure.message }),
  });

  const remove = useMutation({
    mutationFn: () => request(`/api/admin/blog/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setId(null);
      setForm(EMPTY);
      setDirty(false);
      await client.invalidateQueries({ queryKey: ["admin-blog"] });
      toast.success("Post deleted");
    },
    onError: (failure: Error) => toast.error("Not deleted", { description: failure.message }),
  });

  const insert = (before: string, after = "") => {
    const element = area.current;
    const start = element?.selectionStart ?? form.body.length;
    const end = element?.selectionEnd ?? start;
    set("body", form.body.slice(0, start) + before + form.body.slice(start, end) + after + form.body.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + before.length, end + before.length);
    });
  };

  const upload = async (file: File | undefined, cover: boolean) => {
    if (!file) return;
    const body = new FormData();
    body.set("file", file);
    try {
      const { media } = await request<{ media: { id: string; url: string; image: boolean; filename: string } }>("/api/admin/blog/media", { method: "POST", body });
      if (cover) {
        if (!media.image) throw new Error("The cover must be an image.");
        set("coverMediaId", media.id);
      } else {
        const name = media.filename.replace(/[[\]]/g, "");
        insert(`${media.image ? "!" : ""}[${name}](${media.url})`);
      }
      toast.success("Uploaded");
    } catch (failure) {
      toast.error("Upload failed", { description: (failure as Error).message });
    }
  };

  const current = data?.posts.find((post) => post.id === id);
  const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground";

  return (
    <main id="main-content" className="container mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">Blog editor</h1>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm"><Link href="/admin">Admin</Link></Button>
          <Button asChild variant="outline" size="sm"><Link href="/blog">View blog</Link></Button>
          <ThemeToggle />
        </div>
      </div>
      {error ? <p role="alert" className="mt-4 text-sm text-destructive">{(error as Error).message}</p> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside aria-label="Posts" className="space-y-2">
          <Button type="button" className="w-full" onClick={() => open(null)}>New post</Button>
          {data?.posts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => open(post)}
              aria-current={post.id === id}
              className={`w-full rounded-lg p-3 text-left text-sm text-foreground ${post.id === id ? "bg-primary/15" : "bg-card/60 hover:bg-card"}`}
            >
              <span className="block font-medium">{post.title}</span>
              <span className="text-xs text-muted-foreground">{post.status === "published" ? "Published" : "Draft"}</span>
            </button>
          ))}
        </aside>

        <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
          <div className="space-y-1">
            <Label htmlFor="post-title">Title</Label>
            <Input id="post-title" value={form.title} maxLength={160} onChange={(event) => set("title", event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="post-subtitle">Subtitle</Label>
            <Input id="post-subtitle" value={form.subtitle} maxLength={300} onChange={(event) => set("subtitle", event.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="post-font">Font</Label>
              <select id="post-font" className={select} value={form.font} onChange={(event) => set("font", event.target.value as BlogFont)}>
                {Object.entries(BLOG_FONTS).map(([key, font]) => <option key={key} value={key}>{font.label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="post-accent">Color</Label>
              <select id="post-accent" className={select} value={form.accent} onChange={(event) => set("accent", event.target.value as BlogAccent)}>
                {Object.entries(BLOG_ACCENTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="post-tags">Tags (comma separated)</Label>
              <Input id="post-tags" value={form.tags} maxLength={200} onChange={(event) => set("tags", event.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="post-cover">Cover image (PNG, JPEG, GIF or WebP, up to 3 MB)</Label>
            <Input id="post-cover" type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => { void upload(event.target.files?.[0], true); event.target.value = ""; }} />
            {form.coverMediaId ? (
              <div className="flex items-center gap-3 pt-2">
                <img src={`/blog/media/${form.coverMediaId}`} alt="Current cover" className="h-16 rounded-lg" />
                <Button type="button" variant="ghost" size="sm" onClick={() => set("coverMediaId", null)}>Remove cover</Button>
              </div>
            ) : null}
          </div>

          <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1">
            {TOOLS.map((tool) => (
              <Button key={tool.label} type="button" variant="outline" size="icon" aria-label={tool.label} title={tool.label} onClick={() => insert(tool.before, tool.after)}>
                <tool.icon className="size-4" aria-hidden />
              </Button>
            ))}
            <Button asChild variant="outline" size="sm">
              <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
                <Paperclip className="size-4" aria-hidden />
                Add image or PDF
                <input type="file" className="sr-only" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" onChange={(event) => { void upload(event.target.files?.[0], false); event.target.value = ""; }} />
              </label>
            </Button>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="post-body">Text (Markdown)</Label>
              <Textarea id="post-body" ref={area} value={form.body} maxLength={100000} className="min-h-96 font-mono text-sm" onChange={(event) => set("body", event.target.value)} />
            </div>
            <section aria-label="Preview" data-accent={form.accent} style={{ fontFamily: BLOG_FONTS[form.font].stack }} className="min-h-96 rounded-xl bg-card/60 p-4">
              <p className="mb-3 text-2xl font-bold text-foreground">{form.title || "Title"}</p>
              <Markdown>{form.body || "Preview appears here."}</Markdown>
            </section>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={save.isPending || !form.title.trim() || !form.body.trim()} onClick={() => save.mutate("published")}>
              {form.status === "published" ? "Update" : "Publish"}
            </Button>
            <Button type="button" variant="outline" disabled={save.isPending || !form.title.trim() || !form.body.trim()} onClick={() => save.mutate("draft")}>
              {form.status === "published" ? "Unpublish to draft" : "Save draft"}
            </Button>
            {current?.status === "published" ? <Button asChild variant="ghost"><Link href={`/blog/${current.slug}`}>Open post</Link></Button> : null}
            {id ? (
              <Button type="button" variant="ghost" className="ml-auto text-destructive" disabled={remove.isPending} onClick={() => window.confirm("Delete this post for good?") && remove.mutate()}>
                Delete
              </Button>
            ) : null}
          </div>
        </form>
      </div>
    </main>
  );
}
