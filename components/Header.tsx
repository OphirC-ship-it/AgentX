"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton, userInitials } from "@/components/GoogleSignInButton";

export function Header() {
  const { user, status, googleOAuthConfigured, demoAuthEnabled, signOut } = useAuth();
  const pathname = usePathname() || "/";
  const router = useRouter();
  const returnTo = pathname.startsWith("/sign-in") ? "/" : pathname;

  return (
    <header className="border-b border-[#1E293B] bg-[#060913]">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4">
        <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Image
            src="/brand/mccann-digital-logo.png"
            alt="McCann Digital"
            width={333}
            height={144}
            className="h-7 w-auto shrink-0 sm:h-8"
            priority
          />
          <span className="hidden h-6 w-px shrink-0 bg-white/20 sm:block" aria-hidden="true" />
          <span className="hidden min-w-0 sm:block">
            <span className="block text-sm font-semibold tracking-wide text-white">AgentX</span>
            <span className="hidden truncate text-xs text-[#b7c2d4] md:block">
              AI Agent Readiness & Compatibility Checker
            </span>
          </span>
        </Link>
        <nav className="flex min-w-0 shrink items-center gap-2 text-sm sm:gap-3">
          <Link href="/sites" className="whitespace-nowrap text-[#b7c2d4] hover:text-white">
            <span className="sm:hidden">האתרים</span>
            <span className="hidden sm:inline">האתרים שלי</span>
          </Link>
          <Link href="/logs" className="whitespace-nowrap text-[#b7c2d4] hover:text-white">
            <span className="sm:hidden">Logs</span>
            <span className="hidden sm:inline">Scan Logs</span>
          </Link>
          <Link href="/admin" className="whitespace-nowrap text-[#b7c2d4] hover:text-white">
            Admin
          </Link>
          {status === "authenticated" && user ? (
            <div className="flex items-center gap-2">
              {user.picture ? (
                // Google profile photos are remote and already sized for avatars.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.picture}
                  alt=""
                  width={32}
                  height={32}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full border border-white/15 object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#29d4e8] text-xs font-semibold text-[#031016]">
                  {userInitials(user.name, user.email)}
                </span>
              )}
              <span className="hidden max-w-44 truncate text-[#b7c2d4] md:inline">{user.name || user.email}</span>
              <button
                className="btn btn-ghost whitespace-nowrap px-3 py-2"
                onClick={() => {
                  void signOut().then(() => {
                    router.push("/");
                    router.refresh();
                  });
                }}
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <GoogleSignInButton returnTo={returnTo} configured={googleOAuthConfigured} compact />
              {demoAuthEnabled ? (
                <Link
                  href={`/sign-in?returnTo=${encodeURIComponent(returnTo)}`}
                  className="btn btn-ghost whitespace-nowrap px-3 py-2"
                >
                  Demo
                </Link>
              ) : null}
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
