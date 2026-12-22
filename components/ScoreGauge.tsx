export function ScoreGauge({ score, label }: { score: number; label?: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const color = clamped >= 75 ? "#29d4e8" : clamped >= 50 ? "#f58220" : "#fb7185";

  return (
    <div className="flex flex-col items-center">
      <svg width="148" height="148" viewBox="0 0 148 148" aria-label={`Score ${clamped} out of 100`}>
        <circle cx="74" cy="74" r={radius} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="12" />
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 74 74)"
        />
        <text x="74" y="70" textAnchor="middle" fill="#e8eef7" fontSize="32" fontWeight="700">
          {clamped}
        </text>
        <text x="74" y="92" textAnchor="middle" fill="#b7c2d4" fontSize="12">
          / 100
        </text>
      </svg>
      {label ? <p className="mt-1 text-sm text-[#b7c2d4]">{label}</p> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const klass =
    status === "Works" ||
    status === "Passed" ||
    status === "achievable" ||
    status === "Allowed" ||
    status === "Cloudflare detected" ||
    status === "Good"
      ? "badge-works"
      : status === "Partial" || status === "Unknown" || status === "Coming soon" || status === "Cloudflare not detected" || status === "Fair"
        ? "badge-fair"
        : "badge-blocked";
  return <span className={`badge ${klass}`}>{status}</span>;
}
