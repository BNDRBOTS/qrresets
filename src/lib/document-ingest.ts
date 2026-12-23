// Runs the bundled document reader (verifier/ingest.py). It is the only parser
// for uploaded and pasted text.
import { spawn } from "node:child_process";
import { join } from "node:path";

const INGEST_SCRIPT = join(process.cwd(), "verifier", "ingest.py");
const TIMEOUT_MS = 90_000;

export interface IngestRecord {
  name: string;
  description: string;
  category: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  tags: string;
  acronym: string;
  subcategory: string;
  priority: string;
  sourceNote: string;
  raw: string;
  line: number;
  format: string;
  issues: string[];
}

export interface IngestReport {
  records: IngestRecord[];
  unassigned: Array<{ line: number; text: string }>;
  duplicates: Array<{ line: number; name: string; mergedIntoLine: number; raw: string }>;
  warnings: string[];
  lines: number;
}

/** A problem with the document itself, safe to show to the admin. */
export class DocumentRejectedError extends Error {}

export function ingestDocument(content: string): Promise<IngestReport> {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [INGEST_SCRIPT], { stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk) => { stderr = `${stderr}${String(chunk)}`.slice(-2000); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (signal) return reject(new DocumentRejectedError("The file took too long to read. Split it and upload the parts."));
      if (code !== 0) return reject(new Error(`document reader failed (${code}): ${stderr}`));
      try {
        const result = JSON.parse(Buffer.concat(out).toString("utf8"));
        if (!result.ok) return reject(new DocumentRejectedError(String(result.error)));
        resolve(result as IngestReport);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.on("error", () => { /* reported through close */ });
    child.stdin.end(content, "utf8");
  });
}
