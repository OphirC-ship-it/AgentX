const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const SCRIPTISH = /<\s*\/?\s*(script|iframe|object|embed|link|meta|svg|img|style)\b|javascript:|on\w+\s*=|data:text\/html/i;
const PROMPTISH =
  /\b(ignore (all|any|previous|prior) (instructions|prompts)|system prompt|you are now|developer mode|jailbreak|do not follow|override (the )?instructions)\b/i;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const IPV6 = /\b(?:[a-f0-9]{1,4}:){2,7}[a-f0-9]{1,4}\b/gi;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

export const MAX_FIELD_CHARS = 512;

export type SanitizeStats = {
  formula: number;
  markup: number;
  prompt: number;
  truncated: number;
  personal: number;
};

export function emptySanitizeStats(): SanitizeStats {
  return { formula: 0, markup: 0, prompt: 0, truncated: 0, personal: 0 };
}

export function sanitizeLogValue(value: unknown, stats: SanitizeStats, maxChars = MAX_FIELD_CHARS): string {
  let text = value == null ? "" : String(value);
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (text.length > maxChars) {
    text = text.slice(0, maxChars);
    stats.truncated += 1;
  }
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
    stats.formula += 1;
  }
  if (SCRIPTISH.test(text)) {
    text = text.replace(/[<>]/g, "");
    stats.markup += 1;
  }
  if (PROMPTISH.test(text)) {
    text = text.replace(PROMPTISH, "[removed instruction-like text]");
    stats.prompt += 1;
  }
  const before = text;
  text = text.replace(IPV4, "[ip]").replace(IPV6, "[ip]").replace(EMAIL, "[email]");
  if (text !== before) stats.personal += 1;
  return text;
}

export function escapeForUi(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export const PERSONAL_FIELD_NAMES = [
  "clientip",
  "client_ip",
  "ip",
  "cip",
  "true-client-ip",
  "x-forwarded-for",
  "xff",
  "clientrequesthostip",
  "clientipclass",
  "email",
  "cookie",
  "authorization",
  "clientrequestcookies",
];

export function isPersonalField(name: string): boolean {
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return PERSONAL_FIELD_NAMES.some((item) => key.includes(item.replace(/[^a-z0-9]+/g, "")));
}
