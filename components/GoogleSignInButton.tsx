"use client";

type GoogleSignInButtonProps = {
  returnTo?: string;
  configured: boolean;
  compact?: boolean;
  className?: string;
};

export function GoogleSignInButton({
  returnTo = "/",
  configured,
  compact = false,
  className = "",
}: GoogleSignInButtonProps) {
  const href = `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  const label = compact ? (
    <>
      <span className="whitespace-nowrap sm:hidden">Google</span>
      <span className="hidden whitespace-nowrap sm:inline">Sign in with Google</span>
    </>
  ) : (
    "Sign in with Google"
  );
  const classes = `google-signin inline-flex items-center justify-center gap-2.5 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-[#1f1f1f] shadow-sm transition hover:bg-[#f3f4f6] disabled:cursor-not-allowed disabled:opacity-60 ${className}`;

  if (!configured) {
    return (
      <button
        type="button"
        className={classes}
        disabled
        title="Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel to enable Google Sign-In."
      >
        <GoogleMark />
        {label}
      </button>
    );
  }

  return (
    <a href={href} className={classes}>
      <GoogleMark />
      {label}
    </a>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-3.5 5.7-6.7 7.2l6.3 5.3C38.2 37.3 44 31.5 44 24c0-1.3-.1-2.7-.4-3.5z" />
    </svg>
  );
}

export function userInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}
