export const INSTINCT_VIEWPORT = { width: 800, height: 600 } as const;

export const MUSE_HEADLESS_VIEWPORT = { width: 1280, height: 720 } as const;

export const JOURNEY_MAX_LINKS = 3;

export const LEAD_PATH_PATTERN =
  /cart|checkout|contact|book|booking|appointment|reserve|test[\s-]?drive|lead|צור.?קשר|עגלה|הזמן|קבע/i;

export const MOBILE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

export function linuxDesktopChromeUa(version: string): string {
  const chrome = version.split(".")[0] || "131";
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}.0.0.0 Safari/537.36`;
}
