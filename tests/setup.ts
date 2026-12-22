import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-agentx";
process.env.ENABLE_DEMO_AUTH = "true";
process.env.DEMO_AUTH = "true";
process.env.STORE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-store-")), "store.json");
process.env.SCAN_LOG_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-scan-logs-")), "scan-logs.jsonl");
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
