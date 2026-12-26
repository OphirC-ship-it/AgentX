import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-agentx";
process.env.ENABLE_DEMO_AUTH = "true";
process.env.DEMO_AUTH = "true";
process.env.STORE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-store-")), "store.json");
process.env.SCAN_LOG_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-scan-logs-")), "scan-logs.jsonl");
process.env.ACCOUNT_STORE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-accounts-")), "accounts.json");
delete process.env.FIREBASE_PROJECT_ID;
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
