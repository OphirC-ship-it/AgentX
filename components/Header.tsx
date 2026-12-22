"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";

export function Header() {
  const { data: session, status } = useSession();

  return (
    <header className="border-b border-white/10">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4">
        <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#3ee0b2] text-sm font-black text-[#042018]">
            AX
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold tracking-wide">AgentX</span>
            <span className="hidden truncate text-xs text-[#93a0b5] sm:block">
              AI Agent Readiness & Compatibility Checker
            </span>
          </span>
        </Link>
        <nav className="flex shrink-0 items-center gap-2 text-sm sm:gap-3">
          <Link href="/admin" className="whitespace-nowrap text-[#93a0b5] hover:text-white">
            Admin
          </Link>
          {status === "authenticated" ? (
            <>
              <span className="hidden max-w-40 truncate text-[#93a0b5] md:inline">{session.user?.email}</span>
              <button className="btn btn-ghost whitespace-nowrap px-3 py-2" onClick={() => signOut({ callbackUrl: "/" })}>
                Sign out
              </button>
            </>
          ) : (
            <Link href="/sign-in" className="btn btn-primary whitespace-nowrap px-3 py-2">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
