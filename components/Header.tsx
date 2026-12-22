"use client";

import Image from "next/image";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";

export function Header() {
  const { data: session, status } = useSession();

  return (
    <header className="border-b border-white/10 bg-black">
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
          <span className="min-w-0">
            <span className="block text-sm font-semibold tracking-wide text-white">AgentX</span>
            <span className="hidden truncate text-xs text-[#b7c2d4] md:block">
              AI Agent Readiness & Compatibility Checker
            </span>
          </span>
        </Link>
        <nav className="flex shrink-0 items-center gap-2 text-sm sm:gap-3">
          <Link href="/logs" className="whitespace-nowrap text-[#b7c2d4] hover:text-white">
            <span className="sm:hidden">Logs</span>
            <span className="hidden sm:inline">Scan Logs</span>
          </Link>
          <Link href="/admin" className="whitespace-nowrap text-[#b7c2d4] hover:text-white">
            Admin
          </Link>
          {status === "authenticated" ? (
            <>
              <span className="hidden max-w-40 truncate text-[#b7c2d4] md:inline">{session.user?.email}</span>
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
