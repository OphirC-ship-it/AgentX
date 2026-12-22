import { isAdminEmail } from "@/lib/auth-flags";
import { getSession } from "@/lib/session";
import { listE2E, listQuotas, listScans } from "@/lib/store";
import { redirect } from "next/navigation";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in?returnTo=/admin");
  if (!isAdminEmail(session.email)) {
    return (
      <main className="mx-auto w-full max-w-6xl px-5 py-10">
        <p className="text-[#fb7185]">Admin access is restricted.</p>
      </main>
    );
  }

  const [scans, e2eRuns, quotas] = await Promise.all([listScans(30), listE2E(30), listQuotas()]);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-5 py-10">
      <div>
        <p className="text-sm uppercase tracking-[0.16em] text-[#29d4e8]">AgentX back office</p>
        <h1 className="mt-2 text-3xl font-semibold">Recent scans and E2E runs</h1>
      </div>
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label="Scans stored" value={String(scans.length)} />
        <Stat label="E2E runs stored" value={String(e2eRuns.length)} />
        <Stat label="Quota records" value={String(quotas.length)} />
      </section>
      <section className="card overflow-x-auto p-5">
        <h2 className="mb-4 text-lg font-semibold">Scans</h2>
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-[#b7c2d4]">
            <tr>
              <th className="pb-2">URL</th>
              <th className="pb-2">Score</th>
              <th className="pb-2">Status</th>
              <th className="pb-2">Latency</th>
              <th className="pb-2">When</th>
            </tr>
          </thead>
          <tbody>
            {scans.map((scan) => (
              <tr key={scan.id} className="border-t border-white/10">
                <td className="py-2 pr-3">{scan.url}</td>
                <td className="py-2">{scan.overallScore}</td>
                <td className="py-2">{scan.status}</td>
                <td className="py-2">{scan.latencyMs} ms</td>
                <td className="py-2">{new Date(scan.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card overflow-x-auto p-5">
        <h2 className="mb-4 text-lg font-semibold">E2E flow runs</h2>
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-[#b7c2d4]">
            <tr>
              <th className="pb-2">URL</th>
              <th className="pb-2">Flow</th>
              <th className="pb-2">Verdict</th>
              <th className="pb-2">Latency</th>
              <th className="pb-2">When</th>
              <th className="pb-2">User</th>
            </tr>
          </thead>
          <tbody>
            {e2eRuns.map((run) => (
              <tr key={run.id} className="border-t border-white/10">
                <td className="py-2 pr-3">{run.url}</td>
                <td className="py-2">{run.flowId}</td>
                <td className="py-2">{run.verdict}</td>
                <td className="py-2">{run.latencyMs} ms</td>
                <td className="py-2">{new Date(run.createdAt).toLocaleString()}</td>
                <td className="py-2">{run.userEmail || run.userId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card p-5">
        <h2 className="mb-4 text-lg font-semibold">Quota usage</h2>
        <ul className="space-y-2 text-sm text-[#d5deea]">
          {quotas.length ? (
            quotas.map((quota) => (
              <li key={quota.userId}>
                {quota.userId}: {quota.count} E2E runs since {new Date(quota.windowStart).toLocaleString()}
              </li>
            ))
          ) : (
            <li>No E2E quota usage yet.</li>
          )}
        </ul>
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-5">
      <p className="text-sm text-[#b7c2d4]">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}
