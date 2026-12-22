import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { ScanRecord } from "@/lib/types";

const TOKEN_PREFIX = "v1";
const MAX_TOKEN_CHARS = 700_000;

function secretKey(): Buffer {
  const secret = process.env.AUTH_SECRET || "dev-only-agentx-secret-change-me";
  return createHash("sha256").update(secret).digest();
}

export function sealScan(scan: ScanRecord): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(scan), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [TOKEN_PREFIX, iv.toString("base64url"), encrypted.toString("base64url"), tag.toString("base64url")].join(".");
}

export function openScan(token: string | null | undefined): ScanRecord | null {
  if (!token || token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== TOKEN_PREFIX) return null;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const encrypted = Buffer.from(parts[2], "base64url");
    const tag = Buffer.from(parts[3], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const scan = JSON.parse(plaintext) as ScanRecord;
    if (!scan?.id || !scan.url) return null;
    return scan;
  } catch {
    return null;
  }
}
