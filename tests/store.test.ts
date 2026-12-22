import { afterEach, describe, expect, it } from "vitest";
import { storePath } from "@/lib/store";

const ORIGINAL = {
  STORE_PATH: process.env.STORE_PATH,
  DATABASE_URL: process.env.DATABASE_URL,
  VERCEL: process.env.VERCEL,
  NODE_ENV: process.env.NODE_ENV,
};

afterEach(() => {
  restore("STORE_PATH", ORIGINAL.STORE_PATH);
  restore("DATABASE_URL", ORIGINAL.DATABASE_URL);
  restore("VERCEL", ORIGINAL.VERCEL);
  restore("NODE_ENV", ORIGINAL.NODE_ENV);
});

describe("store path", () => {
  it("uses /tmp when no database URL is configured on Vercel", () => {
    delete process.env.STORE_PATH;
    delete process.env.DATABASE_URL;
    process.env.VERCEL = "1";
    expect(storePath()).toBe("/tmp/agentx-store.json");
  });

  it("keeps an explicit STORE_PATH override", () => {
    process.env.STORE_PATH = "/tmp/custom-agentx-store.json";
    expect(storePath()).toBe("/tmp/custom-agentx-store.json");
  });
});

function restore(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
