"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

function safeClientReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("://") || value.includes("\\")) {
    return "/";
  }
  return value;
}

function SignInInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { googleOAuthConfigured, demoAuthEnabled, refresh, status, user } = useAuth();
  const returnTo = safeClientReturnTo(params.get("returnTo") || params.get("callbackUrl"));
  const error = params.get("error");
  const [pending, setPending] = useState(false);

  if (status === "authenticated" && user) {
    return (
      <div className="card w-full p-7">
        <h1 className="text-2xl font-semibold">You are signed in</h1>
        <p className="mt-3 text-sm leading-6 text-[#b7c2d4]">{user.email}</p>
        <button className="btn btn-primary mt-6" onClick={() => router.push(returnTo)}>
          Continue
        </button>
      </div>
    );
  }

  return (
    <div className="card w-full p-7">
      <h1 className="text-2xl font-semibold">Sign in to AgentX</h1>
      <p className="mt-3 text-sm leading-6 text-[#b7c2d4]">
        Unlock the full AI Agent Readiness & Compatibility report, including per-agent evidence, fix recommendations, and E2E flow tests.
      </p>
      {error ? (
        <p className="mt-4 rounded-xl border border-[#fb7185]/30 bg-[#fb7185]/10 p-3 text-sm text-[#fecdd3]">
          {errorMessage(error)}
        </p>
      ) : null}
      <div className="mt-6 space-y-3">
        <GoogleSignInButton returnTo={returnTo} configured={googleOAuthConfigured} className="w-full" />
        {!googleOAuthConfigured ? (
          <p className="text-sm leading-6 text-[#b7c2d4]">
            Google Sign-In turns on after GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are added in Vercel. Demo Sign-In stays available until then.
          </p>
        ) : null}
        {demoAuthEnabled ? (
          <button
            className="btn btn-ghost w-full"
            disabled={pending}
            onClick={() => {
              setPending(true);
              void fetch("/api/auth/demo", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ returnTo }),
              })
                .then(async (response) => {
                  if (!response.ok) throw new Error("Demo Sign-In failed.");
                  await refresh();
                  router.push(returnTo);
                  router.refresh();
                })
                .catch(() => setPending(false));
            }}
          >
            {pending ? "Signing in…" : "Demo Sign-In"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function errorMessage(error: string): string {
  if (error === "google_not_configured") return "Google Sign-In is not configured yet.";
  if (error === "google_denied") return "Google Sign-In was cancelled.";
  if (error === "invalid_state") return "Google Sign-In could not be verified. Try again.";
  return "Google Sign-In failed. Try again.";
}

export function SignInPanel() {
  return (
    <Suspense fallback={<div className="card w-full p-7">Loading sign-in…</div>}>
      <SignInInner />
    </Suspense>
  );
}
