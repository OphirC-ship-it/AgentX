"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type AuthUser = {
  email: string;
  name: string;
  picture: string | null;
  sub: string;
};

type MeResponse = {
  user: AuthUser | null;
  googleOAuthConfigured?: boolean;
  demoAuthEnabled?: boolean;
};

type AuthState = {
  user: AuthUser | null;
  status: "loading" | "authenticated" | "unauthenticated";
  googleOAuthConfigured: boolean;
  demoAuthEnabled: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [demoAuthEnabled, setDemoAuthEnabled] = useState(false);

  const applyMe = useCallback((payload: MeResponse) => {
    setUser(payload.user);
    setGoogleOAuthConfigured(Boolean(payload.googleOAuthConfigured));
    setDemoAuthEnabled(Boolean(payload.demoAuthEnabled));
    setStatus(payload.user ? "authenticated" : "unauthenticated");
  }, []);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
    applyMe((await response.json()) as MeResponse);
  }, [applyMe]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" })
      .then((response) => response.json())
      .then((payload: MeResponse) => {
        if (!cancelled) applyMe(payload);
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setStatus("unauthenticated");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applyMe]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" });
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  const value = useMemo(
    () => ({ user, status, googleOAuthConfigured, demoAuthEnabled, refresh, signOut }),
    [user, status, googleOAuthConfigured, demoAuthEnabled, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return value;
}
