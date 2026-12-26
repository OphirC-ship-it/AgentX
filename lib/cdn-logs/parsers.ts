import type { CdnProvider, NormalizedLogRow } from "@/lib/cdn-logs/types";

export type CdnLogParser = {
  id: CdnProvider;
  label: string;
  detect: (rows: NormalizedLogRow[]) => boolean;
};

export const CDN_PARSERS: CdnLogParser[] = [
  {
    id: "cloudflare",
    label: "Cloudflare",
    detect: (rows) => rows.some((row) => Boolean(row.securityAction || row.cacheStatus)),
  },
  {
    id: "generic",
    label: "Generic CDN export",
    detect: () => true,
  },
];

export function detectParser(rows: NormalizedLogRow[]): CdnLogParser {
  return CDN_PARSERS.find((parser) => parser.id !== "generic" && parser.detect(rows)) ?? CDN_PARSERS[CDN_PARSERS.length - 1];
}
