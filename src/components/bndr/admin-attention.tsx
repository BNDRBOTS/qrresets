"use client";

// Persistent warnings at the top of the dashboard: which cards are shown by
// override, which are hidden, which uploaded records failed, and what was not used.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AdminResourceForm } from "./admin-resource-form";
import { CATEGORIES, type Resource } from "@/lib/types";
import { issueLabel } from "@/lib/issue-labels";

interface Card {
  id: string;
  name: string;
  verified: boolean;
  published: boolean;
  adminOverride: boolean;
}

interface Attention {
  overridden: Card[];
  hidden: Card[];
  failed: Array<{
    id: string;
    name: string;
    category: string | null;
    candidateJson: Record<string, unknown> | null;
    errorsJson: { admissionReason?: string } | null;
    issues: Array<{ code: string; currentValue: string | null; suggestedValue: string | null }>;
  }>;
  problems: Array<{ id: string; status: string; error: string | null }>;
  uploads: Array<{
    runId: string;
    filename: string;
    unassigned: Array<{ line: number; text: string }>;
    warnings: string[];
  }>;
}

async function call<T>(url: string, body?: unknown, method = "POST"): Promise<T> {
  const response = await fetch(url, body === undefined
    ? { cache: "no-store" }
    : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? data?.message ?? `Request failed (${response.status})`);
  return data as T;
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <details className="rounded-lg border border-border/60 bg-card/40 p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        {title} ({count})
      </summary>
      <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">{children}</ul>
    </details>
  );
}

export function AdminAttention() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Resource | null>(null);
  const [categories, setCategories] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: ["admin-attention"],
    queryFn: () => call<Attention>("/api/admin/attention"),
    refetchInterval: 20_000,
  });
  const refresh = () => {
    for (const key of ["admin-attention", "admin-resources", "admin-stats", "verification", "audit"]) {
      qc.invalidateQueries({ queryKey: [key] });
    }
  };
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: refresh,
    onError: (error) => toast.error("That did not work", { description: (error as Error).message }),
  });
  const open = (id: string) =>
    action.mutate(async () => setEditing(await call<Resource>(`/api/admin/resources/${id}`)));

  if (query.isError) {
    return (
      <p role="alert" className="mb-8 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground">
        Warnings could not be loaded, so this page cannot confirm that all is well: {(query.error as Error).message}
      </p>
    );
  }
  const data = query.data;
  if (!data) return null;

  const unused = data.uploads.reduce((sum, upload) => sum + upload.unassigned.length + upload.warnings.length, 0);
  const total = data.overridden.length + data.hidden.length + data.failed.length + data.problems.length + unused;

  const cardRow = (card: Card) => (
    <li key={card.id} className="flex items-center justify-between gap-3 text-sm">
      <button type="button" className="min-w-0 truncate text-left text-foreground underline-offset-4 hover:underline" onClick={() => open(card.id)}>
        {card.name}
      </button>
      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {card.adminOverride ? (card.verified ? "override on, now verified" : "shown, not verified") : "hidden"}
        <Switch
          checked={card.adminOverride}
          disabled={action.isPending}
          aria-label={`Show ${card.name} even though it is not verified`}
          onCheckedChange={(override) => action.mutate(() => call(`/api/admin/resources/${card.id}/override`, { override }))}
        />
      </span>
    </li>
  );

  return (
    <div role="status" className={`mb-8 space-y-3 rounded-xl border p-4 ${total ? "border-amber-500/30 bg-amber-500/10" : "border-border/60 bg-card/35"}`}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        {total ? <AlertTriangle className="size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden /> : <CheckCircle2 className="size-5 shrink-0" aria-hidden />}
        {total
          ? `${data.overridden.length} shown by override · ${data.hidden.length} hidden as unverified · ${data.failed.length} uploads failed checks · ${unused} upload notes`
          : "Every public card has passed verification and nothing is waiting for you."}
      </p>

      <Group title="Public although not verified (override)" count={data.overridden.length}>
        {data.overridden.map(cardRow)}
      </Group>

      <Group title="Cards hidden from the public until verified" count={data.hidden.length}>
        {data.hidden.map(cardRow)}
      </Group>

      <Group title="Uploaded records that failed checks" count={data.failed.length}>
        {data.failed.map((record) => {
          const source = record.candidateJson ?? {};
          const known = CATEGORIES.some((c) => c.slug === record.category);
          const chosen = categories[record.id] ?? (known ? record.category! : "");
          return (
            <li key={record.id} className="space-y-1 rounded-md border border-border/50 p-2 text-sm">
              <p className="font-medium text-foreground">{record.name}</p>
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {record.issues.length ? record.issues.map((issue, index) => (
                  <li key={index}>
                    {issueLabel(issue.code)}
                    {issue.currentValue ? `: ${issue.currentValue}` : ""}
                    {issue.suggestedValue ? ` (other text seen on the page, unconfirmed: ${issue.suggestedValue})` : ""}
                  </li>
                )) : <li>{(record.errorsJson?.admissionReason ?? "Not verified").replace(/_/g, " ")}</li>}
              </ul>
              {typeof source.rawText === "string" && source.rawText ? (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Original text</summary>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2">{source.rawText}</pre>
                </details>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Category for ${record.name}`}
                  value={chosen}
                  onChange={(event) => setCategories((prev) => ({ ...prev, [record.id]: event.target.value }))}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                >
                  <option value="">Choose category…</option>
                  {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.shortName}</option>)}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={action.isPending || !chosen}
                  onClick={() => {
                    if (!window.confirm(`Show "${record.name}" to the public although it has not passed verification?`)) return;
                    action.mutate(() => call(`/api/admin/verification/results/${record.id}/publish`, { override: true, category: chosen }));
                  }}
                >
                  Show anyway
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={action.isPending}
                  onClick={() => action.mutate(() => call(`/api/admin/verification/results/${record.id}`, { publishState: "excluded", reviewState: "reviewed" }, "PATCH"))}
                >
                  Keep hidden
                </Button>
              </div>
            </li>
          );
        })}
      </Group>

      <Group title="Verification runs that are unfinished or failed" count={data.problems.length}>
        {data.problems.map((run) => (
          <li key={run.id} className="text-sm text-foreground">
            {run.id.slice(0, 8)}: {run.status}
            {run.error ? <span className="block break-all text-xs text-muted-foreground">{run.error}</span> : null}
          </li>
        ))}
      </Group>

      <Group title="Lines and warnings from uploads" count={unused}>
        {data.uploads.map((upload) => (
          <li key={upload.runId} className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground">{upload.filename || "Pasted text"}</p>
            {upload.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
            {upload.unassigned.map((line, index) => (
              <p key={`${line.line}-${index}`} className="break-all">Line {line.line} not used: {line.text}</p>
            ))}
          </li>
        ))}
      </Group>

      <Dialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Edit resource</DialogTitle>
            <DialogDescription>Changed contact details are verified again automatically.</DialogDescription>
          </DialogHeader>
          {editing ? <AdminResourceForm editing={editing} onDone={() => { setEditing(null); refresh(); }} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
