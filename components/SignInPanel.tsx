"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function SignInInner() {
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl") || "/";
  const [config, setConfig] = useState<{ google: boolean; demo: boolean } | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/config")
      .then((response) => response.json())
      .then(setConfig)
      .catch(() => setConfig({ google: false, demo: true }));
  }, []);

  return (
    <div className="card w-full p-7">
      <h1 className="text-2xl font-semibold">Sign in to AgentX</h1>
      <p className="mt-3 text-sm leading-6 text-[#b7c2d4]">
        Unlock the full AI Agent Readiness & Compatibility report, including per-agent evidence, fix recommendations, and E2E flow tests.
      </p>
      <div className="mt-6 space-y-3">
        {config?.google ? (
          <button
            className="btn btn-primary w-full"
            disabled={pending !== null}
            onClick={() => {
              setPending("google");
              void signIn("google", { callbackUrl });
            }}
          >
            {pending === "google" ? "Redirecting…" : "Continue with Google"}
          </button>
        ) : (
          <p className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-[#b7c2d4]">
            Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable it.
          </p>
        )}
        {config?.demo ? (
          <button
            className="btn btn-ghost w-full"
            disabled={pending !== null}
            onClick={() => {
              setPending("demo");
              void signIn("demo", { callbackUrl });
            }}
          >
            {pending === "demo" ? "Signing in…" : "Demo Sign-In (local / preview)"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function SignInPanel() {
  return (
    <Suspense fallback={<div className="card w-full p-7">Loading sign-in…</div>}>
      <SignInInner />
    </Suspense>
  );
}
