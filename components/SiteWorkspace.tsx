"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { LangSwitch } from "@/components/SitesDashboard";
import { ModeToggle } from "@/components/ModeToggle";
import { ResultCard } from "@/components/ResultCard";
import {
  rememberReportLang,
  rememberReportMode,
  resolveReportLang,
  useStoredReportLang,
  useStoredReportMode,
  type ReportLang,
  type ReportMode,
} from "@/lib/report-mode";
import { sitesCopy, sitesDir } from "@/lib/sites-copy";

type SitePayload = {
  site: { id: string; domain: string; cdn: { zoneId: string; connectedAt: string; lastPullAt: string | null; lastError: string | null } | null };
  scans: Array<{ id: string; createdAt: string; score: number; status: string }>;
  analyses: Array<{ id: string; createdAt: string; score: number; sampleSize: number; trust: string | null }>;
};

export function SiteWorkspace({ siteId }: { siteId: string }) {
  const router = useRouter();
  const storedMode = useStoredReportMode();
  const storedLang = useStoredReportLang();
  const [modeOverride, setModeOverride] = useState<ReportMode | null>(null);
  const [langOverride, setLangOverride] = useState<ReportLang | null>(null);
  const mode = modeOverride ?? storedMode ?? "caveman";
  const lang = langOverride ?? resolveReportLang(null, storedLang, "he");
  const [data, setData] = useState<SitePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [token, setToken] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [screeningNote, setScreeningNote] = useState<string | null>(null);

  async function reload() {
    const response = await fetch(`/api/sites/${siteId}`, { credentials: "same-origin", cache: "no-store" });
    const payload = (await response.json()) as SitePayload & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load site.");
    setData(payload);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sites/${siteId}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as SitePayload & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load site.");
        if (!cancelled) setData(payload);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load site.");
      });
    return () => {
      cancelled = true;
    };
  }, [siteId]);

  const copy = sitesCopy(lang, mode);
  const cave = mode === "caveman";

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = (form.elements.namedItem("file") as HTMLInputElement | null)?.files?.[0];
    if (!file) return;
    setPending(true);
    setError(null);
    setScreeningNote(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch(`/api/sites/${siteId}/logs`, { method: "POST", body, credentials: "same-origin" });
      const payload = (await response.json()) as { error?: string; analysisId?: string; screening?: { verdict: string; findings: Array<{ message: string }> } };
      if (!response.ok) {
        setScreeningNote(payload.screening?.findings.map((item) => item.message).join(" ") || payload.error || "Upload failed.");
        throw new Error(payload.error || "Upload failed.");
      }
      setScreeningNote(
        payload.screening?.verdict === "passed"
          ? lang === "he"
            ? cave
              ? "הקובץ עבר נקי ✅"
              : "הסינון עבר."
            : "Screening passed."
          : lang === "he"
            ? cave
              ? "הקובץ עבר אחרי שניקינו דברים מסוכנים ✨"
              : "הסינון עבר אחרי ניקוי."
            : "Screening passed after cleaning.",
      );
      if (payload.analysisId) router.push(`/analyses/${payload.analysisId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setPending(false);
    }
  }

  async function connectCdn(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/sites/${siteId}/cdn`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, zoneId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not connect.");
      setToken("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect.");
    } finally {
      setPending(false);
    }
  }

  async function disconnectCdn() {
    setPending(true);
    try {
      await fetch(`/api/sites/${siteId}/cdn`, { method: "DELETE", credentials: "same-origin" });
      await reload();
    } finally {
      setPending(false);
    }
  }

  async function pullCdn() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/sites/${siteId}/cdn/pull`, { method: "POST", credentials: "same-origin" });
      const payload = (await response.json()) as { error?: string; analysisId?: string };
      if (!response.ok) throw new Error(payload.error || "Could not pull logs.");
      if (payload.analysisId) router.push(`/analyses/${payload.analysisId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pull logs.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5" dir={sitesDir(lang)} lang={lang}>
      <ModeToggle
        mode={mode}
        lang={lang}
        onChange={(next) => {
          rememberReportMode(next);
          setModeOverride(next);
        }}
      />
      <div className="flex justify-end">
        <LangSwitch
          lang={lang}
          onChange={(next) => {
            rememberReportLang(next);
            setLangOverride(next);
          }}
        />
      </div>
      <p>
        <Link href="/sites" className="text-sm text-[#22D3EE]">
          {lang === "he" ? "חזרה לאתרים שלי" : "Back to my sites"}
        </Link>
      </p>
      <section className="glass-hero p-5">
        <h1 className="break-all text-3xl font-semibold text-white">{data?.site.domain ?? "…"}</h1>
        <p className="mt-2 text-sm text-[#d5deea]">{copy.uploadLead}</p>
      </section>
      {error ? <p className="text-sm text-[#fb7185]">{error}</p> : null}

      <ResultCard
        lang={lang}
        title={copy.uploadTitle}
        tested={
          lang === "he"
            ? cave
              ? "בודקים שהקובץ הוא רק רשימת אורחים, בלי קבצים מסוכנים."
              : "בודקים סוג קובץ, גודל ותוכן לפני כל ניתוח."
            : "We screen the file type, size, and contents before any analysis."
        }
        expected={lang === "he" ? (cave ? "רק רשימת אורחים מהשומר של האתר." : "ייצוא CSV, JSON או NDJSON.") : "A Cloudflare CSV, JSON, or NDJSON export."}
        why={lang === "he" ? (cave ? "כדי שאף אחד לא יכניס קובץ רע דרך היומן." : "יומן שהועלה לא יכול להפוך לתגיות, לנוסחאות או להוראות.") : "Uploaded logs must never become markup, formulas, or instructions."}
        found={screeningNote || (lang === "he" ? (cave ? "עדיין לא העליתם קובץ." : "עדיין לא הועלה קובץ בביקור הזה.") : "No file uploaded in this visit yet.")}
        score={screeningNote ? 88 : 60}
        details={
          <form className="space-y-3" onSubmit={(event) => void onUpload(event)}>
            <input className="input" type="file" name="file" accept=".csv,.json,.ndjson,.jsonl,.txt,text/csv,application/json" />
            <button className="btn btn-primary" type="submit" disabled={pending}>
              {pending ? (lang === "he" ? "בודקים…" : "Checking…") : lang === "he" ? "להעלות ולבדוק" : "Upload and screen"}
            </button>
          </form>
        }
      />

      <ResultCard
        lang={lang}
        title={copy.connectTitle}
        tested={
          lang === "he"
            ? cave
              ? "מחברים את השומר עם מפתח לקריאה בלבד."
              : "מחברים עם טוקן לקריאה בלבד ומזהה אזור."
            : "Connect Cloudflare with a read-only Analytics/Logs token and zone ID."
        }
        expected={lang === "he" ? (cave ? "למשוך את רשימת האורחים בלי לתת לנו לשנות כלום." : "למשוך בקשות אחרונות בלי הרשאת כתיבה.") : "Pull recent requests without write access."}
        why={lang === "he" ? (cave ? "כדי לא להעלות קובץ ידנית בכל פעם." : "משיכה חוסכת ייצוא ידני, והטוקן לא חוזר לדפדפן.") : "API pulls save a manual export, and the token never returns to the browser."}
        found={
          data?.site.cdn
            ? lang === "he"
              ? cave
                ? "השומר מחובר ✅"
                : `מחובר לאזור ${data.site.cdn.zoneId}`
              : `Connected zone ${data.site.cdn.zoneId}`
            : lang === "he"
              ? "עדיין לא מחובר."
              : "Not connected."
        }
        score={data?.site.cdn ? 90 : 55}
        details={
          <div className="space-y-3">
            {data?.site.cdn ? (
              <>
                {data.site.cdn.lastError ? <p className="text-[#fb7185]">{data.site.cdn.lastError}</p> : null}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button className="btn btn-primary" type="button" disabled={pending} onClick={() => void pullCdn()}>
                    {lang === "he" ? "למשוך ביקורים אחרונים" : "Pull recent requests"}
                  </button>
                  <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => void disconnectCdn()}>
                    {lang === "he" ? "לנתק" : "Disconnect"}
                  </button>
                </div>
              </>
            ) : (
              <form className="space-y-3" onSubmit={(event) => void connectCdn(event)}>
                <input className="input" dir="ltr" value={zoneId} onChange={(event) => setZoneId(event.target.value)} placeholder={lang === "he" ? "מזהה אזור" : "Zone ID"} autoComplete="off" />
                <input className="input" dir="ltr" value={token} onChange={(event) => setToken(event.target.value)} placeholder={lang === "he" ? "מפתח לקריאה בלבד" : "Read-only API token"} type="password" autoComplete="off" />
                <button className="btn btn-primary" type="submit" disabled={pending}>
                  {lang === "he" ? "לחבר" : "Connect"}
                </button>
              </form>
            )}
          </div>
        }
      />

      <section className="card p-5">
        <h2 className="text-lg font-semibold">{lang === "he" ? "היסטוריית סריקות" : "Scan history"}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {data?.scans.map((scan) => (
            <li key={scan.id}>
              <Link className="text-[#22D3EE]" href={`/scan/${scan.id}`}>
                {new Date(scan.createdAt).toLocaleString(lang === "he" ? "he-IL" : "en-US")} · {scan.score}/100
              </Link>
            </li>
          )) ?? null}
        </ul>
      </section>
      <section className="card p-5">
        <h2 className="text-lg font-semibold">{lang === "he" ? "היסטוריית יומנים" : "Log analysis history"}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {data?.analyses.map((item) => (
            <li key={item.id}>
              <Link className="text-[#22D3EE]" href={`/analyses/${item.id}`}>
                {new Date(item.createdAt).toLocaleString(lang === "he" ? "he-IL" : "en-US")} · {item.score}/100 · {item.sampleSize}
              </Link>
            </li>
          )) ?? null}
        </ul>
      </section>
    </div>
  );
}
