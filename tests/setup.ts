import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-agent-readiness";
process.env.DEMO_AUTH = "true";
process.env.STORE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "arc-store-")), "store.json");
