import Image from "next/image";
import { MissionBox } from "@/components/MissionBox";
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
    <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-14">
      <section className="hero-grid">
        <div className="hero-art mx-auto w-full max-w-xl">
          <Image
            src="/brand/cavemen-campfire.png"
            alt="Three cavemen gathered around a glowing cyan speech-bubble campfire"
            width={934}
            height={764}
            className="mx-auto h-auto w-full max-h-[280px] object-contain sm:max-h-[340px] lg:max-h-none"
            unoptimized
            priority
          />
        </div>
        <div className="hero-copy">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#f58220]">
            McCann Digital · The Agent & The Caveman
          </p>
          <p className="mt-2 text-base text-[#29d4e8]">הסוכן ואיש המערות</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            See whether AI agents can actually use your website.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-[#b7c2d4]">
            AgentX is the AI Agent Readiness & Compatibility Checker. Run a free scan of any public URL. Get an Agent Readiness Score, crawler access signals,
            and a clear picture of where ChatGPT, Claude, Perplexity, Grok, and browser agents get blocked.
          </p>
          <div className="mt-8">
            <ScanForm />
          </div>
        </div>
      </section>

      <div className="mt-10">
        <MissionBox allowUrlEdit />
      </div>

      <aside className="card mt-10 p-6">
        <h2 className="text-lg font-semibold">What the first scan checks</h2>
        <ul className="mt-4 grid gap-3 text-sm leading-6 text-[#d5deea] sm:grid-cols-2">
          {checks.map((item) => (
            <li key={item} className="flex gap-3">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#29d4e8]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-4 text-sm text-[#b7c2d4]">
          Sign in after the teaser score to unlock the full per-agent report and an end-to-end
          headless browser flow test.
        </div>
      </aside>
    </main>
  );
}
