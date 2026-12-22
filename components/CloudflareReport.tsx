import { StatusBadge } from "@/components/ScoreGauge";
import type { CloudflareReport } from "@/lib/types";

export function CloudflarePolicyReport({
  report,
  locked,
}: {
  report: CloudflareReport;
  locked: boolean;
}) {
  return (
    <section className="space-y-4">
      <div className="card p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Cloudflare AI access policies</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b7c2d4]">
              Observed Search, Training, and Agents compatibility from public robots.txt, Content-Signal,
              and edge challenge signals. This is not a readout of the private Cloudflare dashboard.
            </p>
          </div>
          <StatusBadge status={report.detected ? "Cloudflare detected" : "Cloudflare not detected"} />
        </div>
        <div className="mt-4 grid gap-3 text-sm text-[#d5deea] md:grid-cols-2">
          <p>Bot Preference Sync: {report.botPreferenceSync ? "managed robots.txt block detected" : "no managed block detected"}</p>
          <p>Content-Signal: {report.contentSignal.raw || "none published"}</p>
          <p className="md:col-span-2">{report.searchForAgents.note}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {report.categories.map((category) => (
          <article key={category.id} className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">{category.name}</h3>
                <p className="mt-1 text-sm text-[#b7c2d4]">{category.description}</p>
              </div>
              <StatusBadge status={category.policy} />
            </div>
            <p className="mt-3 text-sm leading-6 text-[#d5deea]">{category.meaning}</p>
            <ul className="mt-3 space-y-1 text-sm text-[#b7c2d4]">
              {category.agents.map((agent) => (
                <li key={agent.userAgent} className="flex items-center justify-between gap-2">
                  <span>{agent.name}</span>
                  <span>{agent.status}</span>
                </li>
              ))}
            </ul>
            {!locked ? (
              <ul className="mt-4 space-y-1 text-xs leading-5 text-[#b7c2d4]">
                {category.evidence.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs text-[#b7c2d4]">Sign in to see the exact robots.txt, Content-Signal, and HTTP evidence.</p>
            )}
          </article>
        ))}
      </div>

      <div className="card p-6">
        <h2 className="text-xl font-semibold">Personal Agents (Cloudflare Panel)</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b7c2d4]">{report.honestyNote}</p>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {report.personalAgents.map((agent) => (
            <article key={agent.id} className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{agent.name}</h3>
                  <p className="text-sm text-[#b7c2d4]">{agent.vendor}</p>
                </div>
                <StatusBadge status={agent.status} />
              </div>
              <p className="mt-3 text-sm leading-6 text-[#d5deea]">
                {agent.comingSoon
                  ? agent.note
                  : "Status is derived from this vendor’s public robots.txt rules, Content-Signal ai-input, and any challenge seen by this unsigned scan."}
              </p>
              {!locked ? (
                <ul className="mt-3 space-y-1 text-xs leading-5 text-[#b7c2d4]">
                  {agent.evidence.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
