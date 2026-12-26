import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { E2ERecord, QuotaRecord, ScanRecord, StoreShape } from "@/lib/types";

const EMPTY: StoreShape = { scans: [], e2eRuns: [], quotas: {} };
const TMP_STORE_PATH = "/tmp/agentx-store.json";

let writeChain: Promise<unknown> = Promise.resolve();
let resolvedStorePath: string | null = null;

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.VERCEL_ENV ||
      process.env.NEXT_RUNTIME === "edge",
  );
}

export function storePath(): string {
  if (resolvedStorePath) return resolvedStorePath;
  if (process.env.STORE_PATH) return process.env.STORE_PATH;
  // No external database URL: keep writes off the read-only serverless filesystem.
  if (!process.env.DATABASE_URL && (isServerlessRuntime() || process.env.NODE_ENV === "production")) {
    return TMP_STORE_PATH;
  }
  return path.join(process.cwd(), "data", "store.json");
}

async function readStore(): Promise<StoreShape> {
  const primary = storePath();
  const candidates = primary === TMP_STORE_PATH || process.env.STORE_PATH ? [primary] : [primary, TMP_STORE_PATH];
  for (const file of candidates) {
    try {
      const raw = await readFile(/* turbopackIgnore: true */ file, "utf8");
      const parsed = JSON.parse(raw) as StoreShape;
      return {
        scans: parsed.scans ?? [],
        e2eRuns: parsed.e2eRuns ?? [],
        quotas: parsed.quotas ?? {},
      };
    } catch {
      // Try the serverless fallback path next.
    }
  }
  return structuredClone(EMPTY);
}

async function writeStore(store: StoreShape): Promise<void> {
  const payload = JSON.stringify(store, null, 2);
  const primary = storePath();
  try {
    await writeStoreFile(primary, payload);
  } catch (error) {
    if (primary === TMP_STORE_PATH) throw error;
    resolvedStorePath = TMP_STORE_PATH;
    await writeStoreFile(TMP_STORE_PATH, payload);
  }
}

async function writeStoreFile(file: string, payload: string): Promise<void> {
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(/* turbopackIgnore: true */ temp, payload, "utf8");
  await rename(/* turbopackIgnore: true */ temp, file);
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function saveScan(scan: ScanRecord): Promise<void> {
  await withLock(async () => {
    const store = await readStore();
    store.scans.unshift(scan);
    store.scans = store.scans.slice(0, 500);
    await writeStore(store);
  });
  try {
    const { persistenceMode } = await import("@/lib/firebase-admin");
    if (persistenceMode() === "firestore") {
      const { saveOwnedScan } = await import("@/lib/account-store");
      await saveOwnedScan(scan, null);
    }
  } catch {
    // Durable account storage must never hide a completed scan.
  }
}

export async function getScan(id: string): Promise<ScanRecord | null> {
  try {
    const { persistenceMode } = await import("@/lib/firebase-admin");
    if (persistenceMode() === "firestore") {
      const { getOwnedScan } = await import("@/lib/account-store");
      const owned = await getOwnedScan(id);
      if (owned?.scan) return owned.scan;
    }
  } catch {
    // Fall through to the local JSON store.
  }
  const store = await readStore();
  return store.scans.find((scan) => scan.id === id) ?? null;
}

export async function listScans(limit = 50): Promise<ScanRecord[]> {
  const store = await readStore();
  return store.scans.slice(0, limit);
}

export async function saveE2E(run: E2ERecord): Promise<void> {
  await withLock(async () => {
    const store = await readStore();
    store.e2eRuns.unshift(run);
    store.e2eRuns = store.e2eRuns.slice(0, 500);
    await writeStore(store);
  });
}

export async function getE2E(id: string): Promise<E2ERecord | null> {
  const store = await readStore();
  return store.e2eRuns.find((run) => run.id === id) ?? null;
}

export async function listE2E(limit = 50): Promise<E2ERecord[]> {
  const store = await readStore();
  return store.e2eRuns.slice(0, limit);
}

export async function getQuota(userId: string): Promise<QuotaRecord | null> {
  const store = await readStore();
  return store.quotas[userId] ?? null;
}

export async function consumeQuota(
  userId: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; resetAt: string; used: number }> {
  return withLock(async () => {
    const store = await readStore();
    const now = Date.now();
    const current = store.quotas[userId];
    const windowStart = current ? Date.parse(current.windowStart) : 0;
    const fresh = !current || now - windowStart >= windowMs;
    const used = fresh ? 0 : current.count;
    if (used >= limit) {
      const resetAt = new Date(windowStart + windowMs).toISOString();
      return { allowed: false, remaining: 0, resetAt, used };
    }
    const next: QuotaRecord = {
      userId,
      windowStart: fresh ? new Date(now).toISOString() : current.windowStart,
      count: used + 1,
    };
    store.quotas[userId] = next;
    await writeStore(store);
    return {
      allowed: true,
      remaining: Math.max(0, limit - next.count),
      resetAt: new Date(Date.parse(next.windowStart) + windowMs).toISOString(),
      used: next.count,
    };
  });
}

export async function listQuotas(): Promise<QuotaRecord[]> {
  const store = await readStore();
  return Object.values(store.quotas);
}

export async function resetStoreForTests(): Promise<void> {
  resolvedStorePath = null;
  await withLock(async () => {
    await writeStore(structuredClone(EMPTY));
  });
}
