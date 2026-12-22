import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { E2ERecord, QuotaRecord, ScanRecord, StoreShape } from "@/lib/types";

const EMPTY: StoreShape = { scans: [], e2eRuns: [], quotas: {} };

let writeChain: Promise<unknown> = Promise.resolve();

export function storePath(): string {
  if (process.env.STORE_PATH) return process.env.STORE_PATH;
  if (process.env.VERCEL) return "/tmp/agent-readiness-store.json";
  return path.join(process.cwd(), "data", "store.json");
}

async function readStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(/* turbopackIgnore: true */ storePath(), "utf8");
    const parsed = JSON.parse(raw) as StoreShape;
    return {
      scans: parsed.scans ?? [],
      e2eRuns: parsed.e2eRuns ?? [],
      quotas: parsed.quotas ?? {},
    };
  } catch {
    return structuredClone(EMPTY);
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  const file = storePath();
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(/* turbopackIgnore: true */ temp, JSON.stringify(store, null, 2), "utf8");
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
}

export async function getScan(id: string): Promise<ScanRecord | null> {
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
  await withLock(async () => {
    await writeStore(structuredClone(EMPTY));
  });
}
