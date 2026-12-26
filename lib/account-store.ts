import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAdminFirestore, persistenceMode } from "@/lib/firebase-admin";
import { isServerlessRuntime } from "@/lib/store";
import type {
  AccountStoreShape,
  AccountUser,
  CdnConnectionPublic,
  LogAnalysisRecord,
  LogUploadRecord,
  OwnedScanRecord,
  SiteRecord,
} from "@/lib/account-types";
import type { ScanRecord } from "@/lib/types";
import { normalizeDomain, siteIdFor } from "@/lib/domain";

const EMPTY: AccountStoreShape = { users: [], sites: [], scans: [], uploads: [], analyses: [] };
const TMP_PATH = "/tmp/agentx-accounts.json";

let writeChain: Promise<unknown> = Promise.resolve();

export function accountStorePath(): string {
  if (process.env.ACCOUNT_STORE_PATH) return process.env.ACCOUNT_STORE_PATH;
  if (isServerlessRuntime() || process.env.NODE_ENV === "production") return TMP_PATH;
  return path.join(process.cwd(), "data", "accounts.json");
}

export function accountsPersistenceMode() {
  return persistenceMode();
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readFileStore(): Promise<AccountStoreShape> {
  try {
    const raw = await readFile(/* turbopackIgnore: true */ accountStorePath(), "utf8");
    const parsed = JSON.parse(raw) as AccountStoreShape;
    return {
      users: parsed.users ?? [],
      sites: parsed.sites ?? [],
      scans: parsed.scans ?? [],
      uploads: parsed.uploads ?? [],
      analyses: parsed.analyses ?? [],
    };
  } catch {
    return structuredClone(EMPTY);
  }
}

async function writeFileStore(store: AccountStoreShape): Promise<void> {
  const file = accountStorePath();
  await mkdir(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(/* turbopackIgnore: true */ temp, JSON.stringify(store, null, 2), "utf8");
  await rename(/* turbopackIgnore: true */ temp, file);
}

async function firestore() {
  return getAdminFirestore();
}

export async function upsertUser(user: Omit<AccountUser, "createdAt" | "updatedAt">): Promise<AccountUser> {
  const now = new Date().toISOString();
  const db = await firestore();
  if (db) {
    const ref = db.collection("users").doc(user.id);
    const existing = await ref.get();
    const record: AccountUser = {
      ...user,
      createdAt: existing.exists ? String(existing.data()?.createdAt || now) : now,
      updatedAt: now,
    };
    await ref.set(record, { merge: true });
    return record;
  }
  return withLock(async () => {
    const store = await readFileStore();
    const current = store.users.find((item) => item.id === user.id);
    const record: AccountUser = {
      ...user,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    };
    store.users = [record, ...store.users.filter((item) => item.id !== user.id)];
    await writeFileStore(store);
    return record;
  });
}

export async function getOrCreateSite(ownerId: string, domainInput: string): Promise<SiteRecord> {
  const domain = normalizeDomain(domainInput);
  const id = siteIdFor(ownerId, domain);
  const now = new Date().toISOString();
  const db = await firestore();
  if (db) {
    const ref = db.collection("sites").doc(id);
    const existing = await ref.get();
    if (existing.exists) return existing.data() as SiteRecord;
    const site: SiteRecord = {
      id,
      ownerId,
      domain,
      createdAt: now,
      updatedAt: now,
      latestScanId: null,
      latestAnalysisId: null,
      cdn: null,
    };
    await ref.set(site);
    return site;
  }
  return withLock(async () => {
    const store = await readFileStore();
    const current = store.sites.find((item) => item.id === id);
    if (current) return current;
    const site: SiteRecord = {
      id,
      ownerId,
      domain,
      createdAt: now,
      updatedAt: now,
      latestScanId: null,
      latestAnalysisId: null,
      cdn: null,
    };
    store.sites.unshift(site);
    await writeFileStore(store);
    return site;
  });
}

export async function saveOwnedScan(scan: ScanRecord, ownerId: string | null): Promise<OwnedScanRecord> {
  const existing = await getOwnedScan(scan.id);
  const owner = ownerId ?? existing?.ownerId ?? null;
  const domain = normalizeDomain(scan.url);
  let siteId: string | null = existing?.siteId ?? null;
  if (owner) {
    const site = await getOrCreateSite(owner, domain);
    siteId = site.id;
    await touchSite(site.id, { latestScanId: scan.id });
  }
  const record: OwnedScanRecord = {
    id: scan.id,
    ownerId: owner,
    siteId,
    domain,
    createdAt: scan.createdAt,
    scan: stripScanSecrets(scan),
  };
  const db = await firestore();
  if (db) {
    await db.collection("scans").doc(scan.id).set(record);
    return record;
  }
  return withLock(async () => {
    const store = await readFileStore();
    store.scans = [record, ...store.scans.filter((item) => item.id !== scan.id)].slice(0, 500);
    await writeFileStore(store);
    return record;
  });
}

export async function getOwnedScan(id: string): Promise<OwnedScanRecord | null> {
  const db = await firestore();
  if (db) {
    const snap = await db.collection("scans").doc(id).get();
    return snap.exists ? (snap.data() as OwnedScanRecord) : null;
  }
  const store = await readFileStore();
  return store.scans.find((item) => item.id === id) ?? null;
}

export async function claimScanForUser(scan: ScanRecord, ownerId: string): Promise<OwnedScanRecord> {
  return saveOwnedScan(scan, ownerId);
}

export async function listSitesForUser(ownerId: string): Promise<SiteRecord[]> {
  const db = await firestore();
  if (db) {
    const snap = await db.collection("sites").where("ownerId", "==", ownerId).get();
    return snap.docs.map((doc) => doc.data() as SiteRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const store = await readFileStore();
  return store.sites.filter((site) => site.ownerId === ownerId);
}

export async function getSiteForUser(siteId: string, ownerId: string): Promise<SiteRecord | null> {
  const db = await firestore();
  const site = db
    ? ((await db.collection("sites").doc(siteId).get()).data() as SiteRecord | undefined) ?? null
    : (await readFileStore()).sites.find((item) => item.id === siteId) ?? null;
  if (!site || site.ownerId !== ownerId) return null;
  return site;
}

export async function listScansForSite(siteId: string, ownerId: string): Promise<OwnedScanRecord[]> {
  const site = await getSiteForUser(siteId, ownerId);
  if (!site) return [];
  const db = await firestore();
  if (db) {
    const snap = await db.collection("scans").where("siteId", "==", siteId).get();
    return snap.docs
      .map((doc) => doc.data() as OwnedScanRecord)
      .filter((item) => item.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const store = await readFileStore();
  return store.scans.filter((item) => item.siteId === siteId && item.ownerId === ownerId);
}

export async function saveUpload(record: LogUploadRecord): Promise<void> {
  const db = await firestore();
  if (db) {
    await db.collection("logUploads").doc(record.id).set(record);
    return;
  }
  await withLock(async () => {
    const store = await readFileStore();
    store.uploads = [record, ...store.uploads.filter((item) => item.id !== record.id)].slice(0, 500);
    await writeFileStore(store);
  });
}

export async function saveAnalysis(record: LogAnalysisRecord): Promise<void> {
  await touchSite(record.siteId, { latestAnalysisId: record.id });
  const db = await firestore();
  if (db) {
    await db.collection("logAnalyses").doc(record.id).set(record);
    return;
  }
  await withLock(async () => {
    const store = await readFileStore();
    store.analyses = [record, ...store.analyses.filter((item) => item.id !== record.id)].slice(0, 500);
    await writeFileStore(store);
  });
}

export async function getAnalysisForUser(id: string, ownerId: string): Promise<LogAnalysisRecord | null> {
  const db = await firestore();
  const record = db
    ? ((await db.collection("logAnalyses").doc(id).get()).data() as LogAnalysisRecord | undefined) ?? null
    : (await readFileStore()).analyses.find((item) => item.id === id) ?? null;
  if (!record || record.ownerId !== ownerId) return null;
  return record;
}

export async function listAnalysesForSite(siteId: string, ownerId: string): Promise<LogAnalysisRecord[]> {
  const site = await getSiteForUser(siteId, ownerId);
  if (!site) return [];
  const db = await firestore();
  if (db) {
    const snap = await db.collection("logAnalyses").where("siteId", "==", siteId).get();
    return snap.docs
      .map((doc) => doc.data() as LogAnalysisRecord)
      .filter((item) => item.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const store = await readFileStore();
  return store.analyses.filter((item) => item.siteId === siteId && item.ownerId === ownerId);
}

export async function getUploadForUser(id: string, ownerId: string): Promise<LogUploadRecord | null> {
  const db = await firestore();
  const record = db
    ? ((await db.collection("logUploads").doc(id).get()).data() as LogUploadRecord | undefined) ?? null
    : (await readFileStore()).uploads.find((item) => item.id === id) ?? null;
  if (!record || record.ownerId !== ownerId) return null;
  return record;
}

export async function saveCdnConnection(siteId: string, ownerId: string, connection: SiteRecord["cdn"]): Promise<SiteRecord | null> {
  const site = await getSiteForUser(siteId, ownerId);
  if (!site) return null;
  const next = { ...site, cdn: connection, updatedAt: new Date().toISOString() };
  const db = await firestore();
  if (db) {
    await db.collection("sites").doc(siteId).set(next);
    return next;
  }
  return withLock(async () => {
    const store = await readFileStore();
    store.sites = store.sites.map((item) => (item.id === siteId ? next : item));
    await writeFileStore(store);
    return next;
  });
}

export function publicCdn(site: SiteRecord): CdnConnectionPublic | null {
  if (!site.cdn) return null;
  return {
    provider: site.cdn.provider,
    zoneId: site.cdn.zoneId,
    connectedAt: site.cdn.connectedAt,
    lastPullAt: site.cdn.lastPullAt,
    lastError: site.cdn.lastError,
  };
}

export async function latestScanForSite(siteId: string, ownerId: string): Promise<ScanRecord | null> {
  const scans = await listScansForSite(siteId, ownerId);
  return scans[0]?.scan ?? null;
}

export async function resetAccountsForTests(): Promise<void> {
  await withLock(async () => {
    await writeFileStore(structuredClone(EMPTY));
  });
}

async function touchSite(siteId: string, patch: Partial<Pick<SiteRecord, "latestScanId" | "latestAnalysisId">>): Promise<void> {
  const now = new Date().toISOString();
  const db = await firestore();
  if (db) {
    await db.collection("sites").doc(siteId).set({ ...patch, updatedAt: now }, { merge: true });
    return;
  }
  await withLock(async () => {
    const store = await readFileStore();
    store.sites = store.sites.map((site) => (site.id === siteId ? { ...site, ...patch, updatedAt: now } : site));
    await writeFileStore(store);
  });
}

function stripScanSecrets(scan: ScanRecord): ScanRecord {
  return { ...scan, requesterIp: null };
}
