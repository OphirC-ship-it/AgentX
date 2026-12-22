"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";

export function Header() {
  const { data: session, status } = useSession();

  return (
    <header className="border-b border-white/10">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
        <Link href="/" className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#3ee0b2] text-sm font-black text-[#042018]">
            AX
          </span>
          <span>
            <span className="block text-sm font-semibold tracking-wide">AgentX</span>
            <span className="block text-xs text-[#93a0b5]">AI Agent Readiness & Compatibility Checker</span>
          </span>
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link href="/admin" className="text-[#93a0b5] hover:text-white">
            Admin
          </Link>
          {status === "authenticated" ? (
            <>
              <span className="hidden text-[#93a0b5] sm:inline">{session.user?.email}</span>
              <button className="btn btn-ghost py-2" onClick={() => signOut({ callbackUrl: "/" })}>
                Sign out
              </button>
            </>
          ) : (
            <Link href="/sign-in" className="btn btn-primary py-2">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
