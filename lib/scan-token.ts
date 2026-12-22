import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { authSecret } from "@/lib/signed-token";
import type { ScanRecord } from "@/lib/types";

const TOKEN_PREFIX_V1 = "v1";
const TOKEN_PREFIX_V2 = "v2";
const MAX_TOKEN_CHARS = 700_000;
const MAX_SCAN_JSON_BYTES = 2_000_000;

function secretKey(): Buffer {
  return createHash("sha256").update(authSecret()).digest();
}

export function sealScan(scan: ScanRecord): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const compressed = deflateRawSync(Buffer.from(JSON.stringify(scan), "utf8"));
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [TOKEN_PREFIX_V2, iv.toString("base64url"), encrypted.toString("base64url"), tag.toString("base64url")].join(".");
}

export function openScan(token: string | null | undefined): ScanRecord | null {
  if (!token || token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || !parts[1] || !parts[2] || !parts[3]) return null;
  const [prefix, ivPart, encryptedPart, tagPart] = parts;
  if (prefix !== TOKEN_PREFIX_V1 && prefix !== TOKEN_PREFIX_V2) return null;
  try {
    const iv = Buffer.from(ivPart, "base64url");
    const encrypted = Buffer.from(encryptedPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const plaintext =
      prefix === TOKEN_PREFIX_V2
        ? inflateRawSync(decrypted, { maxOutputLength: MAX_SCAN_JSON_BYTES }).toString("utf8")
        : decrypted.toString("utf8");
    const scan = JSON.parse(plaintext) as ScanRecord;
    if (!scan?.id || !scan.url) return null;
    return scan;
  } catch {
    return null;
  }
}

export function sealUncompressedScanForTests(scan: ScanRecord): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(scan), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [TOKEN_PREFIX_V1, iv.toString("base64url"), encrypted.toString("base64url"), tag.toString("base64url")].join(".");
}
