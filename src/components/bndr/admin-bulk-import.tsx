"use client";

import { useMemo, useRef, useState } from "react";
import { Download, FileJson, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { importResources, type ResourceImportResult } from "@/lib/api";
import { issueLabel } from "@/lib/issue-labels";

type ImportMode = "append" | "replace";
type ImportFormat = "auto" | "txt" | "markdown" | "json" | "xml";

function parseCount(text: string): number | null {
  try {
    const value = JSON.parse(text) as { resources?: unknown };
    return Array.isArray(value.resources) ? value.resources.length : null;
  } catch {
    return null;
  }
}

// Names every record the publication gate holds back, so none vanishes silently.
function warnHeld(names: string[] | undefined, outcome: string) {
  if (!names?.length) return;
  toast.warning(`${names.length} record(s) ${outcome}`, {
    description: `No publishable contact details or failed a publication check: ${names.join("; ")}`,
    duration: Infinity,
    closeButton: true,
  });
}

export function AdminBulkImport({ onDone }: { onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [json, setJson] = useState("");
  const [format, setFormat] = useState<ImportFormat>("auto");
  const [filename, setFilename] = useState("");
  // Append (non-destructive, verification-gated) is the default; replace is
  // an explicit opt-in destructive action with typed confirmation + snapshot.
  const [mode, setMode] = useState<ImportMode>("append");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [report, setReport] = useState<ResourceImportResult | null>(null);
  const count = useMemo(() => parseCount(json), [json]);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error("File is larger than 8 MiB.");
      return;
    }
    setFilename(file.name);
    const extension = file.name.toLowerCase().split(".").pop();
    if (extension === "xml" || extension === "txt") {
      setFormat(extension);
    } else if (extension === "md" || extension === "markdown") {
      setFormat("markdown");
    } else if (extension === "json") {
      setFormat("json");
    } else {
      setFormat("auto");
    }
    setJson(await file.text());
  }

  async function submit() {
    if (!json.trim()) {
      toast.error("Paste or upload resource content first.");
      return;
    }
    if (mode === "replace" && confirmation !== "REPLACE") {
      toast.error('Type REPLACE before replacing the database.');
      return;
    }

    const payload = {
      content: json,
      ...(format === "auto" ? {} : { format }),
      ...(filename ? { filename } : {}),
      mode,
      confirmReplace: mode === "replace",
    };

    setSubmitting(true);
    try {
      const result = await importResources(payload);
      setReport(result);
      toast.success(
        mode === "replace"
          ? `Replaced ${result.removed} rows with ${result.inserted} validated rows.`
          : `Staged ${result.staged ?? 0} rows for automatic verification. Track review and publication in the Verification tab.`,
      );
      warnHeld(result.heldUnpublished, "were saved but are not public");
      setConfirmation("");
      onDone();
    } catch (error) {
      toast.error("Import failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function preview() {
    if (!json.trim()) {
      toast.error("Paste or upload resource content first.");
      return;
    }
    const payload = {
      content: json,
      ...(format === "auto" ? {} : { format }),
      ...(filename ? { filename } : {}),
      mode,
      confirmReplace: mode === "replace",
      dryRun: true,
    };
    setPreviewing(true);
    try {
      const result = await importResources(payload);
      setReport(result);
      toast.info(
        mode === "replace"
          ? `Dry run: would remove ${result.wouldRemove ?? 0} current rows and insert ${result.wouldInsert ?? 0} rows. Nothing was written.`
          : `Dry run: would stage ${result.wouldStage ?? 0} rows for automatic verification. Nothing was written.`,
      );
      warnHeld(result.heldUnpublished, "would not be public");
    } catch (error) {
      toast.error("Dry run failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-5">
      <div className="rounded-xl border border-border/70 bg-card/35 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Bulk resource import</h3>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Upload or paste TXT, Markdown, JSON, or XML. Every row passes the
              same parser, canonicalizer, validators, dedupe gate, and viability
              gate before one transaction starts.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            {/* A normal anchor is required here so the API response downloads as a file. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/api/admin/resources/export">
              <Download className="size-4" aria-hidden /> Download current backup
            </a>
          </Button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="import-mode">Import mode</Label>
            <select
              id="import-mode"
              value={mode}
              onChange={(event) => setMode(event.target.value as ImportMode)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="append">Append to current resources</option>
              <option value="replace">Replace every resource</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="import-format">Input format</Label>
            <select
              id="import-format"
              value={format}
              onChange={(event) => setFormat(event.target.value as ImportFormat)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="auto">Auto-detect</option>
              <option value="txt">TXT</option>
              <option value="markdown">Markdown</option>
              <option value="json">JSON</option>
              <option value="xml">XML</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="resource-file">Resource file</Label>
            <Input
              ref={inputRef}
              id="resource-file"
              type="file"
              accept=".txt,.md,.markdown,.json,.xml,.jsonl,.ndjson,.csv,.tsv,text/csv,text/plain,text/markdown,application/json,application/xml,text/xml"
              onChange={(event) => loadFile(event.target.files?.[0])}
            />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="resource-json">Resource input</Label>
            <span className="text-xs text-muted-foreground">
              {count == null ? `${format === "auto" ? "Auto-detect" : format.toUpperCase()} input` : `${count} JSON row${count === 1 ? "" : "s"} detected`}
            </span>
          </div>
          <Textarea
            id="resource-json"
            value={json}
            onChange={(event) => setJson(event.target.value)}
            placeholder={'Paste TXT, Markdown, JSON, or XML resource records'}
            className="min-h-72 font-mono text-xs"
            spellCheck={false}
          />
        </div>

        {mode === "replace" ? (
          <div className="mt-4 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
            <Label htmlFor="replace-confirmation">Type REPLACE to authorize deletion of the current resource rows</Label>
            <Input
              id="replace-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              placeholder="REPLACE"
            />
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={preview}
            disabled={previewing || submitting || !json.trim()}
          >
            {previewing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Dry run
          </Button>
          <Button
            type="button"
            onClick={submit}
            disabled={submitting || !json.trim() || (mode === "replace" && confirmation !== "REPLACE")}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : mode === "replace" ? (
              <Upload className="size-4" aria-hidden />
            ) : (
              <FileJson className="size-4" aria-hidden />
            )}
            {submitting ? "Validating and importing…" : mode === "replace" ? "Replace resources" : "Append resources"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Maximum 5,000 records / 8 MiB. Uploaded files are checked before anything becomes public.
          </p>
        </div>

        {report ? (
          <div role="status" className="mt-5 space-y-3 rounded-lg border border-border/60 p-4 text-sm">
            <p className="font-medium text-foreground">
              {report.records?.length ?? report.staged ?? report.wouldStage ?? report.wouldInsert ?? report.inserted} records read ·{" "}
              {report.unassigned?.length ?? 0} lines not used · {report.duplicates?.length ?? 0} repeats merged
            </p>
            {report.warnings?.map((warning, index) => <p key={index}>{warning}</p>)}
            {report.unassigned?.length ? (
              <ul className="max-h-40 overflow-y-auto text-xs text-muted-foreground">
                {report.unassigned.map((line, index) => <li key={index} className="break-all">Line {line.line}: {line.text}</li>)}
              </ul>
            ) : null}
            {report.records?.length ? (
              <ul className="max-h-96 space-y-2 overflow-y-auto">
                {report.records.map((record, index) => (
                  <li key={index} className="rounded-md border border-border/50 p-2">
                    <p className="font-medium text-foreground">{record.name || "(no name)"}</p>
                    <p className="break-all text-xs text-muted-foreground">
                      {[`line ${record.line}`, record.category || "no category", record.phone, record.email, record.website].filter(Boolean).join(" · ")}
                    </p>
                    {record.issues.length ? (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        {record.issues.map((code) => issueLabel(`UPLOAD_${code}`)).join("; ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
