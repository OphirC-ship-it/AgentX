import { clampScore, tierColor, tierFromScore } from "@/lib/result-score";

function polar(cx: number, cy: number, radius: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function arcPath(cx: number, cy: number, radius: number, startDeg: number, sweepDeg: number) {
  const start = polar(cx, cy, radius, startDeg);
  const end = polar(cx, cy, radius, startDeg + sweepDeg);
  const large = sweepDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

export function ScoreGauge({ score, label }: { score: number; label?: string }) {
  const clamped = clampScore(score);
  const tier = tierFromScore(clamped);
  const color = tierColor(tier);
  const sweep = 270 * (clamped / 100);

  return (
    <div className="score-gauge flex flex-col items-center">
      <svg width="156" height="156" viewBox="0 0 156 156" aria-label={`Score ${clamped} out of 100`}>
        <circle cx="78" cy="78" r="70" fill="#111C33" stroke="#1E293B" strokeWidth="1" />
        <path d={arcPath(78, 78, 54, 135, 270)} fill="none" stroke="#1E293B" strokeWidth="8" strokeLinecap="round" />
        {sweep > 0 ? (
          <path d={arcPath(78, 78, 54, 135, sweep)} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" />
        ) : null}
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
