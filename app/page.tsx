import { ScanForm } from "@/components/ScanForm";

const checks = [
  "Cloudflare Search, Training, and Agents policies from robots.txt and Content-Signal",
  "Bot Preference Sync, Turnstile/challenge markers, and /.well-known/search",
  "Personal Agents from the Cloudflare panel, including Instinct as Coming soon",
  "robots.txt rules for GPTBot, ClaudeBot, PerplexityBot, Google-Extended, Grok/xAI, and more",
  "llms.txt / llms-full.txt presence and structure",
  "HTTP status, X-Robots-Tag, Content-Signal, WAF and CAPTCHA indicators",
  "SSR text density, semantic landmarks, JSON-LD, OpenGraph, and sitemap.xml",
];

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-12 sm:py-16">
      <section className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-[#3ee0b2]">
            AgentX
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            See whether AI agents can actually use your website.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-[#93a0b5]">
            AgentX is the AI Agent Readiness & Compatibility Checker. Run a free scan of any public URL. Get an Agent Readiness Score, crawler access signals,
            and a clear picture of where ChatGPT, Claude, Perplexity, Grok, and browser agents get blocked.
          </p>
          <div className="mt-8">
            <ScanForm />
          </div>
        </div>
        <aside className="card p-6">
          <h2 className="text-lg font-semibold">What the first scan checks</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-[#c5d0e0]">
            {checks.map((item) => (
              <li key={item} className="flex gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3ee0b2]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-[#93a0b5]">
            Sign in after the teaser score to unlock the full per-agent report and an end-to-end
            headless browser flow test.
          </div>
        </aside>
      </section>
    </main>
  );
}
