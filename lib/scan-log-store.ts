import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import {
  SCAN_LOG_LIMIT,
  mergeScanLogs,
  type ScanLogEntry,
  type ScanLogStorageMode,
} from "@/lib/scan-log";

const BLOB_PATH = "agentx-scan-logs.json";
const REDIS_KEY = "agentx:scan-logs";

let memory: ScanLogEntry[] = [];
let writeChain: Promise<unknown> = Promise.resolve();

export function scanLogPath(): string {
  return process.env.SCAN_LOG_PATH || "/tmp/agentx-scan-logs.jsonl";
}

export function scanLogStorageMode(): ScanLogStorageMode {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY)) {
    return "firestore";
  }
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) return "upstash";
  return "ephemeral-file";
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function remember(entries: ScanLogEntry[]): ScanLogEntry[] {
  memory = mergeScanLogs(entries, memory).slice(0, SCAN_LOG_LIMIT);
  return memory;
}

export async function appendScanLog(entry: ScanLogEntry): Promise<void> {
  await withLock(async () => {
    remember([entry]);
    const mode = scanLogStorageMode();
    try {
      if (mode === "firestore") {
        const { getAdminFirestore } = await import("@/lib/firebase-admin");
        const db = getAdminFirestore();
        if (db) {
          await db.collection("scanLogs").doc(entry.id).set(entry);
          return;
        }
      }
      if (mode === "blob") {
        const current = await readBlobLogs();
        await writeBlobLogs(mergeScanLogs([entry], current).slice(0, SCAN_LOG_LIMIT));
        return;
      }
      if (mode === "upstash") {
        await upstash(["LPUSH", REDIS_KEY, JSON.stringify(entry)]);
        await upstash(["LTRIM", REDIS_KEY, "0", String(SCAN_LOG_LIMIT - 1)]);
        return;
      }
      await appendFileLog(entry);
    } catch {
      await appendFileLog(entry).catch(() => undefined);
    }
  });
}

export async function listScanLogs(): Promise<ScanLogEntry[]> {
  const mode = scanLogStorageMode();
  let remote: ScanLogEntry[] = [];
  try {
    if (mode === "firestore") remote = await readFirestoreLogs();
    else if (mode === "blob") remote = await readBlobLogs();
    else if (mode === "upstash") remote = await readUpstashLogs();
    else remote = await readFileLogs();
  } catch {
    remote = await readFileLogs().catch(() => []);
  }
  return remember([...remote, ...(await readFileLogs().catch(() => []))]).slice(0, SCAN_LOG_LIMIT);
}

export async function getScanLog(id: string): Promise<ScanLogEntry | null> {
  const logs = await listScanLogs();
  return logs.find((entry) => entry.id === id) ?? null;
}

export async function attachScanLogUser(id: string, userEmail: string): Promise<void> {
  if (!id || !userEmail) return;
  await withLock(async () => {
    const logs = await listScanLogsUnlocked();
    const current = logs.find((entry) => entry.id === id);
    if (!current || current.userEmail === userEmail) return;
    const updated = { ...current, userEmail };
    const next = mergeScanLogs([updated], logs.filter((entry) => entry.id !== id)).slice(0, SCAN_LOG_LIMIT);
    memory = next;
    const mode = scanLogStorageMode();
    try {
      if (mode === "firestore") {
        const { getAdminFirestore } = await import("@/lib/firebase-admin");
        const db = getAdminFirestore();
        if (db) {
          await db.collection("scanLogs").doc(updated.id).set(updated);
          return;
        }
      }
      if (mode === "blob") {
        await writeBlobLogs(next);
        return;
      }
      if (mode === "upstash") {
        await upstash(["DEL", REDIS_KEY]);
        for (const entry of [...next].reverse()) {
          await upstash(["LPUSH", REDIS_KEY, JSON.stringify(entry)]);
        }
        await upstash(["LTRIM", REDIS_KEY, "0", String(SCAN_LOG_LIMIT - 1)]);
        return;
      }
      await writeFileLogs(next);
    } catch {
      await writeFileLogs(next).catch(() => undefined);
    }
  });
}

async function listScanLogsUnlocked(): Promise<ScanLogEntry[]> {
  const mode = scanLogStorageMode();
  let remote: ScanLogEntry[] = [];
  try {
    if (mode === "firestore") remote = await readFirestoreLogs();
    else if (mode === "blob") remote = await readBlobLogs();
    else if (mode === "upstash") remote = await readUpstashLogs();
    else remote = await readFileLogs();
  } catch {
    remote = await readFileLogs().catch(() => []);
  }
  return mergeScanLogs(remote, await readFileLogs().catch(() => []), memory).slice(0, SCAN_LOG_LIMIT);
}

async function writeFileLogs(entries: ScanLogEntry[]): Promise<void> {
  const file = scanLogPath();
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const chronological = [...entries].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  await writeFile(
    /* turbopackIgnore: true */ file,
    chronological.length ? `${chronological.map((item) => JSON.stringify(item)).join("\n")}\n` : "",
    "utf8",
  );
}

export async function resetScanLogsForTests(): Promise<void> {
  memory = [];
  const file = scanLogPath();
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true }).catch(() => undefined);
  await writeFile(/* turbopackIgnore: true */ file, "", "utf8").catch(() => undefined);
}

async function appendFileLog(entry: ScanLogEntry): Promise<void> {
  const file = scanLogPath();
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  await appendFile(/* turbopackIgnore: true */ file, `${JSON.stringify(entry)}\n`, "utf8");
  const logs = await readFileLogs();
  if (logs.length > SCAN_LOG_LIMIT) {
    await writeFile(
      /* turbopackIgnore: true */ file,
      `${logs.slice(0, SCAN_LOG_LIMIT).map((item) => JSON.stringify(item)).join("\n")}\n`,
      "utf8",
    );
  }
}

async function readFirestoreLogs(): Promise<ScanLogEntry[]> {
  const { getAdminFirestore } = await import("@/lib/firebase-admin");
  const db = getAdminFirestore();
  if (!db) return [];
  const snap = await db.collection("scanLogs").limit(SCAN_LOG_LIMIT).get();
  return mergeScanLogs(snap.docs.map((doc) => doc.data() as ScanLogEntry)).slice(0, SCAN_LOG_LIMIT);
}

async function readFileLogs(): Promise<ScanLogEntry[]> {
  try {
    const raw = await readFile(/* turbopackIgnore: true */ scanLogPath(), "utf8");
    const entries = raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as ScanLogEntry];
        } catch {
          return [];
        }
      });
    return mergeScanLogs(entries).slice(0, SCAN_LOG_LIMIT);
  } catch {
    return [];
  }
}

async function readBlobLogs(): Promise<ScanLogEntry[]> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return [];
  for (const access of ["private", "public"] as const) {
    try {
      const result = await get(BLOB_PATH, { access, token, useCache: false });
      if (!result || result.statusCode === 304 || !result.stream) continue;
      const text = await new Response(result.stream).text();
      const parsed = JSON.parse(text) as ScanLogEntry[];
      return Array.isArray(parsed) ? mergeScanLogs(parsed).slice(0, SCAN_LOG_LIMIT) : [];
    } catch {
      // Try the other access mode, then fall through.
    }
  }
  return [];
}

async function writeBlobLogs(entries: ScanLogEntry[]): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("BLOB_READ_WRITE_TOKEN is not set.");
  const body = JSON.stringify(entries);
  let lastError: unknown;
  for (const access of ["private", "public"] as const) {
    try {
      await put(BLOB_PATH, body, {
        access,
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
      });
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Could not write scan logs to Vercel Blob.");
}

async function readUpstashLogs(): Promise<ScanLogEntry[]> {
  const rows = (await upstash(["LRANGE", REDIS_KEY, "0", String(SCAN_LOG_LIMIT - 1)])) as string[] | null;
  if (!Array.isArray(rows)) return [];
  return mergeScanLogs(
    rows.flatMap((row) => {
      try {
        return [JSON.parse(row) as ScanLogEntry];
      } catch {
        return [];
      }
    }),
  ).slice(0, SCAN_LOG_LIMIT);
}

async function upstash(command: Array<string | number>): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Upstash Redis is not configured.");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    throw new Error(`Upstash request failed with HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as { result?: unknown; error?: string };
  if (payload.error) throw new Error(payload.error);
  return payload.result;
}
