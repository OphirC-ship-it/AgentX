import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as googleStart } from "@/app/api/auth/google/route";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as getMe } from "@/app/api/auth/me/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import {
  createOAuthCookie,
  createOAuthState,
  createPkcePair,
  googleRedirectUri,
  OAUTH_COOKIE,
  readOAuthState,
  resolveAppOrigin,
  safeReturnTo,
  verifyOAuthState,
} from "@/lib/oauth";
import {
  createSessionToken,
  readSessionToken,
  SESSION_COOKIE,
  sessionCookieHeader,
} from "@/lib/session-cookie";
import { signPayload } from "@/lib/signed-token";
import { demoAuthEnabled } from "@/lib/auth-flags";

describe("Google OAuth helpers", () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    vi.unstubAllGlobals();
  });

  it("generates and verifies CSRF state", () => {
    const state = createOAuthState();
    expect(state.length).toBeGreaterThan(20);
    const saved = {
      state,
      returnTo: "/scan/abc",
      codeVerifier: "verifier",
      exp: Math.floor(Date.now() / 1000) + 60,
    };
    expect(verifyOAuthState(saved, state)).toBe(true);
    expect(verifyOAuthState(saved, "tampered")).toBe(false);
    expect(verifyOAuthState(null, state)).toBe(false);
  });

  it("signs and verifies the stateless session cookie", () => {
    const token = createSessionToken({
      email: "ada@example.com",
      name: "Ada Lovelace",
      picture: "https://example.com/ada.png",
      sub: "google-sub-1",
    });
    const session = readSessionToken(token);
    expect(session).toMatchObject({
      email: "ada@example.com",
      name: "Ada Lovelace",
      picture: "https://example.com/ada.png",
      sub: "google-sub-1",
    });
    expect(session?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(readSessionToken(`${token}x`)).toBeNull();
    expect(readSessionToken(createSessionToken({
      email: "ada@example.com",
      name: "Ada",
      picture: null,
      sub: "google-sub-1",
      exp: Math.floor(Date.now() / 1000) - 10,
    }))).toBeNull();
    expect(sessionCookieHeader(token)).toContain(`${SESSION_COOKIE}=`);
    expect(sessionCookieHeader(token)).toContain("HttpOnly");
    expect(sessionCookieHeader(token)).toContain("SameSite=Lax");
  });

  it("resolves the redirect URI from NEXT_PUBLIC_APP_URL or forwarded headers", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://agentx-alpha-ruddy.vercel.app/";
    const configured = new Request("http://localhost:3000/api/auth/google", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "preview.example",
      },
    });
    expect(resolveAppOrigin(configured)).toBe("https://agentx-alpha-ruddy.vercel.app");
    expect(googleRedirectUri(configured)).toBe("https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback");

    delete process.env.NEXT_PUBLIC_APP_URL;
    const forwarded = new Request("http://localhost:3000/api/auth/google", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "agentx-alpha-ruddy.vercel.app",
      },
    });
    expect(googleRedirectUri(forwarded)).toBe("https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback");

    const local = new Request("http://localhost:3000/api/auth/google");
    expect(googleRedirectUri(local)).toBe("http://localhost:3000/api/auth/google/callback");
  });

  it("allows only relative returnTo paths", () => {
    expect(safeReturnTo("/scan/abc")).toBe("/scan/abc");
    expect(safeReturnTo("/scan/abc?tab=full")).toBe("/scan/abc?tab=full");
    expect(safeReturnTo("https://evil.example")).toBe("/");
    expect(safeReturnTo("//evil.example")).toBe("/");
    expect(safeReturnTo("/\\evil.example")).toBe("/");
    expect(safeReturnTo("/%2f%2fevil.example")).toBe("/");
    expect(safeReturnTo("/\\n/admin")).toBe("/");
    expect(safeReturnTo(null)).toBe("/");
  });

  it("starts Google OAuth with state, PKCE, and the production callback", async () => {
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    const response = await googleStart(
      new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/google?returnTo=/scan/scan-1", {
        headers: {
          "x-forwarded-proto": "https",
          "x-forwarded-host": "agentx-alpha-ruddy.vercel.app",
        },
      }),
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") || "");
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback",
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("state")).toBeTruthy();
    expect(response.headers.get("set-cookie")).toContain(`${OAUTH_COOKIE}=`);

    const rejected = await googleStart(
      new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/google?returnTo=https://evil.example"),
    );
    const rejectedLocation = new URL(rejected.headers.get("location") || "");
    const cookie = rejected.headers.get("set-cookie") || "";
    const request = new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback", {
      headers: { cookie: cookie.split(";")[0] },
    });
    expect(readOAuthState(request)?.returnTo).toBe("/");
    expect(rejectedLocation.searchParams.get("state")).toBeTruthy();
  });

  it("completes the callback, sets a session, and returns to the scan page", async () => {
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    const state = createOAuthState();
    const { codeVerifier } = createPkcePair();
    const cookie = createOAuthCookie({
      state,
      returnTo: "/scan/scan-1",
      codeVerifier,
      exp: Math.floor(Date.now() / 1000) + 60,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return Response.json({ access_token: "access-token" });
        }
        return Response.json({
          sub: "google-sub-1",
          email: "ada@example.com",
          email_verified: true,
          name: "Ada Lovelace",
          picture: "https://example.com/ada.png",
        });
      }),
    );

    const response = await googleCallback(
      new Request(
        `https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback?code=abc&state=${state}`,
        {
          headers: {
            cookie: cookie.split(";")[0],
            "x-forwarded-proto": "https",
            "x-forwarded-host": "agentx-alpha-ruddy.vercel.app",
          },
        },
      ),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://agentx-alpha-ruddy.vercel.app/scan/scan-1");
    const setCookie = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie") || ""];
    expect(setCookie.join(";")).toContain(`${SESSION_COOKIE}=`);

    const sessionCookie = setCookie.find((item) => item.startsWith(`${SESSION_COOKIE}=`)) || "";
    const me = await getMe(
      new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/me", {
        headers: { cookie: sessionCookie.split(";")[0] },
      }),
    );
    const payload = (await me.json()) as {
      user: { email: string; sub: string } | null;
      googleOAuthConfigured: boolean;
    };
    expect(payload.googleOAuthConfigured).toBe(true);
    expect(payload.user?.email).toBe("ada@example.com");
    expect(payload.user?.sub).toBe("google-sub-1");

    const signedOut = await logout(
      new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/logout", {
        method: "POST",
        headers: { Origin: "https://agentx-alpha-ruddy.vercel.app" },
      }),
    );
    expect(signedOut.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("rejects a callback with a mismatched state", async () => {
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    const cookie = createOAuthCookie({
      state: "expected-state",
      returnTo: "/scan/scan-1",
      codeVerifier: "verifier",
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const response = await googleCallback(
      new Request("https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback?code=abc&state=other", {
        headers: {
          cookie: cookie.split(";")[0],
          "x-forwarded-proto": "https",
          "x-forwarded-host": "agentx-alpha-ruddy.vercel.app",
        },
      }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("error=invalid_state");
    expect(response.headers.get("location")).toContain("returnTo=%2Fscan%2Fscan-1");
  });

  it("keeps demo sign-in available on Vercel preview when Google is not configured", () => {
    const original = {
      ENABLE_DEMO_AUTH: process.env.ENABLE_DEMO_AUTH,
      DEMO_AUTH: process.env.DEMO_AUTH,
      NODE_ENV: process.env.NODE_ENV,
      VERCEL_ENV: process.env.VERCEL_ENV,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    };
    delete process.env.ENABLE_DEMO_AUTH;
    delete process.env.DEMO_AUTH;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(demoAuthEnabled()).toBe(true);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(demoAuthEnabled()).toBe(false);
    vi.unstubAllEnvs();
    restoreEnv("ENABLE_DEMO_AUTH", original.ENABLE_DEMO_AUTH);
    restoreEnv("DEMO_AUTH", original.DEMO_AUTH);
    restoreEnv("GOOGLE_CLIENT_ID", original.GOOGLE_CLIENT_ID);
    restoreEnv("GOOGLE_CLIENT_SECRET", original.GOOGLE_CLIENT_SECRET);
  });

  it("reports when Google OAuth is not configured", async () => {
    const me = await getMe(new Request("http://localhost:3000/api/auth/me"));
    const payload = (await me.json()) as { user: null; googleOAuthConfigured: boolean };
    expect(payload.user).toBeNull();
    expect(payload.googleOAuthConfigured).toBe(false);
    expect(signPayload({ ok: true })).toContain(".");
  });
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
