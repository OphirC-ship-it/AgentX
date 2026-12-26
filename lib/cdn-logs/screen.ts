import { emptySanitizeStats, isPersonalField, sanitizeLogValue, type SanitizeStats } from "@/lib/cdn-logs/sanitize";
import type { CdnProvider, LogFormat, NormalizedLogRow, ScreeningFinding, ScreeningResult } from "@/lib/cdn-logs/types";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export const ALLOWED_EXTENSIONS = [".csv", ".json", ".ndjson", ".jsonl", ".txt"];

const ARCHIVE_MAGIC: Array<{ name: string; bytes: number[] }> = [
  { name: "zip", bytes: [0x50, 0x4b] },
  { name: "gzip", bytes: [0x1f, 0x8b] },
  { name: "7z", bytes: [0x37, 0x7a, 0xbc, 0xaf] },
  { name: "rar", bytes: [0x52, 0x61, 0x72, 0x21] },
  { name: "pdf", bytes: [0x25, 0x50, 0x44, 0x46] },
  { name: "exe", bytes: [0x4d, 0x5a] },
  { name: "elf", bytes: [0x7f, 0x45, 0x4c, 0x46] },
];

export type ScreenedUpload = {
  screening: ScreeningResult;
  rows: NormalizedLogRow[];
};

export function screenLogUpload(input: {
  filename: string;
  bytes: Buffer;
  declaredType?: string | null;
}): ScreenedUpload {
  const filename = sanitizeFilename(input.filename);
  const findings: ScreeningFinding[] = [];
  const droppedPersonalFields = new Set<string>();
  const stats = emptySanitizeStats();

  const reject = (code: string, message: string): ScreenedUpload => ({
    screening: {
      verdict: "rejected",
      format: null,
      provider: null,
      filename,
      bytes: input.bytes.length,
      rowsAccepted: 0,
      rowsRejected: 0,
      findings: [{ code, message, count: 1 }],
      droppedPersonalFields: [],
    },
    rows: [],
  });

  if (!input.bytes.length) return reject("empty", "The file is empty.");
  if (input.bytes.length > MAX_UPLOAD_BYTES) {
    return reject("too_large", `The file is larger than ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`);
  }
  if (looksBinary(input.bytes)) return reject("binary", "Archives, programs, and binary files are not accepted.");
  const ext = extensionOf(filename);
  if (ext && !ALLOWED_EXTENSIONS.includes(ext)) {
    return reject("bad_extension", "Only CSV, JSON, or NDJSON log exports are accepted.");
  }

  const text = input.bytes.toString("utf8");
  if (text.includes("\u0000")) return reject("binary", "The file contains binary data.");

  const format = detectFormat(filename, text, input.declaredType);
  if (!format) return reject("bad_format", "The file is not a CSV, JSON, or NDJSON log export.");

  const parsed = parseRawRows(format, text);
  if (!parsed.ok) return reject("malformed", parsed.error);

  if (parsed.rows.length > MAX_ROWS) {
    findings.push({
      code: "row_cap",
      message: `Only the first ${MAX_ROWS.toLocaleString()} rows were kept.`,
      count: parsed.rows.length - MAX_ROWS,
    });
  }

  const limited = parsed.rows.slice(0, MAX_ROWS);
  const rows: NormalizedLogRow[] = [];
  let rowsRejected = 0;
  let provider: CdnProvider = "generic";

  for (const raw of limited) {
    for (const key of Object.keys(raw)) {
      if (isPersonalField(key)) droppedPersonalFields.add(key);
    }
    const normalized = normalizeRow(raw, stats);
    if (!normalized) {
      rowsRejected += 1;
      continue;
    }
    if (looksLikeCloudflare(raw)) provider = "cloudflare";
    rows.push(normalized);
  }

  if (parsed.malformed) {
    findings.push({
      code: "malformed_rows",
      message: "Some rows were incomplete or malformed and were skipped.",
      count: parsed.malformed,
    });
    rowsRejected += parsed.malformed;
  }
  addStatFindings(findings, stats);
  if (droppedPersonalFields.size) {
    findings.push({
      code: "personal_data",
      message: "IP addresses and other personal fields were dropped and never stored.",
      count: droppedPersonalFields.size,
    });
  }
  if (!rows.length) return reject("no_rows", "No usable log rows remained after screening.");

  const cleaned = findings.length > 0 || stats.formula + stats.markup + stats.prompt + stats.truncated + stats.personal > 0;
  return {
    screening: {
      verdict: cleaned ? "passed_with_cleaning" : "passed",
      format,
      provider,
      filename,
      bytes: input.bytes.length,
      rowsAccepted: rows.length,
      rowsRejected,
      findings,
      droppedPersonalFields: [...droppedPersonalFields],
    },
    rows,
  };
}

function sanitizeFilename(name: string): string {
  return name.replace(/[/\\]/g, "_").replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 120) || "upload.csv";
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index).toLowerCase() : "";
}

function looksBinary(bytes: Buffer): boolean {
  for (const magic of ARCHIVE_MAGIC) {
    if (magic.bytes.every((value, index) => bytes[index] === value)) return true;
  }
  const sample = bytes.subarray(0, Math.min(bytes.length, 800));
  let weird = 0;
  for (const value of sample) {
    if (value === 0) return true;
    if (value < 9 || (value > 13 && value < 32)) weird += 1;
  }
  return weird / sample.length > 0.3;
}

function detectFormat(filename: string, text: string, declaredType?: string | null): LogFormat | null {
  const ext = extensionOf(filename);
  const trimmed = text.trim();
  const type = (declaredType || "").toLowerCase();
  if (ext === ".ndjson" || ext === ".jsonl" || type.includes("ndjson")) return "ndjson";
  if (ext === ".json" || type.includes("json")) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "json";
  }
  if (ext === ".csv" || type.includes("csv") || trimmed.includes(",")) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed.includes("\n{") ? "ndjson" : "json";
    return "csv";
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "json";
  if (trimmed.split("\n").every((line) => !line.trim() || line.trim().startsWith("{"))) return "ndjson";
  return null;
}

function parseRawRows(format: LogFormat, text: string): { ok: true; rows: Record<string, unknown>[]; malformed: number } | { ok: false; error: string } {
  try {
    if (format === "json") {
      const parsed = JSON.parse(text) as unknown;
      const rows = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { logs?: unknown }).logs)
          ? ((parsed as { logs: unknown[] }).logs)
          : parsed && typeof parsed === "object" && Array.isArray((parsed as { result?: unknown }).result)
            ? ((parsed as { result: unknown[] }).result)
            : null;
      if (!rows) return { ok: false, error: "JSON logs must be an array of request objects." };
      return { ok: true, rows: rows.filter(isRecord), malformed: rows.length - rows.filter(isRecord).length };
    }
    if (format === "ndjson") {
      const rows: Record<string, unknown>[] = [];
      let malformed = 0;
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as unknown;
          if (isRecord(parsed)) rows.push(parsed);
          else malformed += 1;
        } catch {
          malformed += 1;
        }
      }
      return { ok: true, rows, malformed };
    }
    return parseCsv(text);
  } catch {
    return { ok: false, error: "The log file could not be parsed." };
  }
}

function parseCsv(text: string): { ok: true; rows: Record<string, unknown>[]; malformed: number } | { ok: false; error: string } {
  const records = splitCsv(text);
  if (records.length < 2) return { ok: false, error: "CSV logs need a header row and at least one data row." };
  const headers = records[0].map((item) => item.trim());
  if (!headers.some(Boolean)) return { ok: false, error: "CSV header row is missing." };
  const rows: Record<string, unknown>[] = [];
  let malformed = 0;
  for (const record of records.slice(1)) {
    if (record.every((cell) => !cell.trim())) continue;
    if (record.length === 1 && !record[0].trim()) continue;
    const row: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      if (header) row[header] = record[index] ?? "";
    });
    if (!Object.values(row).some((value) => String(value).trim())) {
      malformed += 1;
      continue;
    }
    rows.push(row);
  }
  return { ok: true, rows, malformed };
}

function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      current.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      current.push(cell);
      rows.push(current);
      current = [];
      cell = "";
      continue;
    }
    if (char === "\r") continue;
    cell += char;
  }
  if (cell || current.length) {
    current.push(cell);
    rows.push(current);
  }
  return rows;
}

function normalizeRow(raw: Record<string, unknown>, stats: SanitizeStats): NormalizedLogRow | null {
  const get = (...names: string[]) => {
    for (const name of names) {
      const match = Object.keys(raw).find((key) => key.toLowerCase() === name.toLowerCase());
      if (match && !isPersonalField(match)) return sanitizeLogValue(raw[match], stats);
    }
    return "";
  };
  const path = get("clientRequestPath", "path", "uri", "request_uri", "ClientRequestPath");
  const userAgent = get("userAgent", "ClientRequestUserAgent", "ua", "user_agent");
  const host = get("clientRequestHTTPHost", "host", "ClientRequestHost", "hostname");
  if (!path && !userAgent && !host) return null;
  return {
    datetime: emptyToNull(get("datetime", "EdgeStartTimestamp", "timestamp", "time")),
    referer: get("clientRequestReferer", "referer", "ClientRequestReferer"),
    securityAction: get("securityAction", "SecurityAction", "action", "WAFAction") || "unknown",
    userAgent,
    method: (get("clientRequestHTTPMethodName", "method", "ClientRequestMethod") || "GET").toUpperCase(),
    host,
    path: path || "/",
    status: toStatus(get("edgeResponseStatus", "status", "EdgeResponseStatus", "statusCode")),
    cacheStatus: get("cacheStatus", "CacheCacheStatus", "cache"),
    country: get("clientCountryName", "country", "ClientCountry").slice(0, 8),
    originStatus: toStatus(get("originResponseStatus", "OriginResponseStatus")),
  };
}

function looksLikeCloudflare(raw: Record<string, unknown>): boolean {
  const keys = Object.keys(raw).map((key) => key.toLowerCase());
  return keys.includes("edgeresponsestatus") || keys.includes("securityaction") || keys.includes("clientrequesthttphost");
}

function toStatus(value: string): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function emptyToNull(value: string): string | null {
  return value.trim() ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function addStatFindings(findings: ScreeningFinding[], stats: SanitizeStats): void {
  if (stats.formula) findings.push({ code: "formula", message: "Spreadsheet formula cells were neutralized.", count: stats.formula });
  if (stats.markup) findings.push({ code: "markup", message: "Script or HTML markup was stripped from log fields.", count: stats.markup });
  if (stats.prompt) findings.push({ code: "prompt", message: "Instruction-like text was neutralized so logs cannot steer the analysis.", count: stats.prompt });
  if (stats.truncated) findings.push({ code: "truncated", message: "Oversized fields were shortened.", count: stats.truncated });
  if (stats.personal) findings.push({ code: "pii_in_fields", message: "IP addresses or emails inside fields were redacted.", count: stats.personal });
}
