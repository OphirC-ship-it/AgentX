import { clampScore, tierColor, tierFromScore } from "@/lib/result-score";

export function ScoreGauge({ score, label }: { score: number; label?: string }) {
  const clamped = clampScore(score);
  const tier = tierFromScore(clamped);
  const color = tierColor(tier);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="score-gauge flex flex-col items-center">
      <svg width="156" height="156" viewBox="0 0 156 156" aria-label={`Score ${clamped} out of 100`}>
        <circle cx="78" cy="78" r="70" fill="#111C33" stroke="#1E293B" strokeWidth="1" />
        <circle cx="78" cy="78" r={radius} fill="none" stroke="#1E293B" strokeWidth="8" />
        <circle
          cx="78"
          cy="78"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 78 78)"
        />
        <text x="78" y="74" textAnchor="middle" fill="#F8FAFC" fontSize="32" fontWeight="700">
          {clamped}
        </text>
        <text x="78" y="96" textAnchor="middle" fill="#94A3B8" fontSize="12">
          / 100
        </text>
      </svg>
      <span className="badge mt-2" style={{ color, border: `1px solid ${color}55`, background: "#111C33" }}>
        {tier}
      </span>
      {label ? <p className="mt-1 text-sm text-[#94A3B8]">{label}</p> : null}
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
