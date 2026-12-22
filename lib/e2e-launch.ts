import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import type { Browser } from "playwright-core";

export type LaunchedBrowser = {
  browser: Browser;
  source: "local" | "serverless";
  cleanup: () => Promise<void>;
};

const LOCAL_ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"];
const LAUNCH_TIMEOUT_MS = 20_000;

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.AWS_EXECUTION_ENV);
}

export function chromiumForcedOff(): boolean {
  return process.env.AGENTX_FORCE_NO_CHROMIUM === "true" || process.env.AGENTX_FORCE_SESSION_ENGINE === "true";
}

export async function launchE2EBrowser(): Promise<LaunchedBrowser | null> {
  if (chromiumForcedOff()) return null;

  if (isServerlessRuntime()) {
    return launchServerlessChromium();
  }

  const local = await launchLocalChromium();
  if (local) return local;
  return launchServerlessChromium();
}

async function launchLocalChromium(): Promise<LaunchedBrowser | null> {
  const playwright = await loadPlaywright();
  if (!playwright) return null;
  const executablePath = resolveLocalChromiumPath(playwright);
  if (!executablePath) return null;
  try {
    const browser = await withTimeout(
      playwright.chromium.launch({
        headless: true,
        executablePath,
        args: LOCAL_ARGS,
      }),
      LAUNCH_TIMEOUT_MS,
    );
    return {
      browser,
      source: "local",
      cleanup: async () => {
        await browser.close().catch(() => undefined);
      },
    };
  } catch {
    return null;
  }
}

async function launchServerlessChromium(): Promise<LaunchedBrowser | null> {
  if (process.platform !== "linux") return null;
  try {
    const chromiumModule = await import("@sparticuz/chromium");
    const chromium = chromiumModule.default;
    chromium.setGraphicsMode = false;
    const playwright = await import("playwright-core");
    const executablePath = await withTimeout(chromium.executablePath(), LAUNCH_TIMEOUT_MS);
    if (!executablePath) return null;
    const browser = await withTimeout(
      playwright.chromium.launch({
        args: chromium.args,
        executablePath,
        headless: true,
      }),
      LAUNCH_TIMEOUT_MS,
    );
    return {
      browser,
      source: "serverless",
      cleanup: async () => {
        await browser.close().catch(() => undefined);
        await cleanupPlaywrightTemp();
      },
    };
  } catch {
    return null;
  }
}

async function loadPlaywright(): Promise<typeof import("playwright") | typeof import("playwright-core") | null> {
  try {
    return await import("playwright");
  } catch {
    try {
      return await import("playwright-core");
    } catch {
      return null;
    }
  }
}

function chromePath(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((value): value is string => Boolean(value));
  return candidates.find((candidate) => existsSync(candidate));
}

function resolveLocalChromiumPath(playwright: typeof import("playwright") | typeof import("playwright-core")): string | undefined {
  const system = chromePath();
  if (system) return system;
  try {
    const bundled = playwright.chromium.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    return undefined;
  }
  return undefined;
}

async function cleanupPlaywrightTemp(): Promise<void> {
  const entries = await readdir("/tmp").catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith("playwright"))
      .map((name) => rm(`/tmp/${name}`, { recursive: true, force: true }).catch(() => undefined)),
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Chromium launch timed out.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
