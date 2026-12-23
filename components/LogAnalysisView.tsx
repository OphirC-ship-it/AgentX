"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LangSwitch } from "@/components/SitesDashboard";
import { ModeToggle } from "@/components/ModeToggle";
import { ResultCard } from "@/components/ResultCard";
import type { LogAnalysisRecord, LogUploadRecord } from "@/lib/account-types";
import {
  rememberReportLang,
  rememberReportMode,
  resolveReportLang,
  useStoredReportLang,
  useStoredReportMode,
  type ReportLang,
  type ReportMode,
} from "@/lib/report-mode";
import { groupLabel, sitesCopy, sitesDir } from "@/lib/sites-copy";

type Payload = {
  analysis: LogAnalysisRecord;
  site: { id: string; domain: string } | null;
  screening: LogUploadRecord["screening"] | null;
};

export function LogAnalysisView({ analysisId }: { analysisId: string }) {
  const storedMode = useStoredReportMode();
  const storedLang = useStoredReportLang();
  const [modeOverride, setModeOverride] = useState<ReportMode | null>(null);
  const [langOverride, setLangOverride] = useState<ReportLang | null>(null);
  const mode = modeOverride ?? storedMode ?? "caveman";
  const lang = langOverride ?? resolveReportLang(null, storedLang, "he");
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/analyses/${analysisId}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as Payload & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load analysis.");
        setData(payload);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load analysis."));
  }, [analysisId]);

  const copy = sitesCopy(lang, mode);
  const cave = mode === "caveman";
  const analysis = data?.analysis.analysis;
  const comparison = data?.analysis.comparison;
  const screening = data?.screening;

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
      {data?.site ? (
        <p>
          <Link href={`/sites/${data.site.id}`} className="text-sm text-[#22D3EE]">
            {data.site.domain}
          </Link>
        </p>
      ) : null}
      {error ? <p className="text-[#fb7185]">{error}</p> : null}
      {!data && !error ? <p className="text-[#b7c2d4]">{lang === "he" ? "טוען…" : "Loading…"}</p> : null}

      {screening ? (
        <ResultCard
          eyebrow={copy.screeningTitle}
          title={
            screening.verdict === "rejected"
              ? cave
                ? "הקובץ לא עבר 🛑"
                : "Screening rejected the file"
              : screening.verdict === "passed"
                ? cave
                  ? "הקובץ עבר נקי ✅"
                  : "Screening passed"
                : cave
                  ? "הקובץ עבר אחרי ניקוי ✨"
                  : "Screening passed after cleaning"
          }
          tested={cave ? "בדקנו סוג קובץ, גודל, וסימנים מסוכנים בתוך הרשימה." : "File type, size, formula injection, markup, prompt-like text, and personal data."}
          expected={cave ? "רק רשימת אורחים נקייה." : "Only cleaned request rows remain."}
          why={cave ? "כדי שהיומן לא יוכל להזיק לאתר או לבלבל את הבדיקה." : "Log text must never become HTML, spreadsheet formulas, or instructions."}
          found={
            cave
              ? `נשמרו ${screening.rowsAccepted} שורות. ${screening.findings.length ? "ניקינו כמה דברים." : "לא היה צורך לנקות."}`
              : `${screening.rowsAccepted} rows kept, ${screening.rowsRejected} rejected.`
          }
          score={screening.verdict === "rejected" ? 20 : screening.verdict === "passed" ? 96 : 78}
          details={
            <ul className="space-y-2">
              {screening.findings.map((finding) => (
                <li key={finding.code}>
                  {finding.message} ({finding.count})
                </li>
              ))}
              {screening.droppedPersonalFields.length ? (
                <li>
                  {lang === "he" ? "שדות אישיים שהוסרו: " : "Dropped personal fields: "}
                  {screening.droppedPersonalFields.join(", ")}
                </li>
              ) : (
                <li>{lang === "he" ? "לא נשמרו כתובות IP." : "IP addresses were not stored."}</li>
              )}
            </ul>
          }
        />
      ) : null}

      {analysis ? (
        <>
          <ResultCard
            eyebrow={copy.analysisTitle}
            title={cave ? `ראינו ${analysis.sampleSize} ביקורים 👀` : `${analysis.sampleSize} requests analyzed`}
            tested={cave ? "ספרנו מי בא, מי נחסם, ולאן הלכו." : "Classified user agents, status, cache, paths, and security actions."}
            expected={cave ? "להבין מי באמת מגיע לאתר." : "A clear picture of real traffic beside the scan."}
            why={cave ? "הבדיקה לבד לא רואה את כל האורחים האמיתיים." : "A live scan cannot see every real visitor."}
            found={analysis.caveat}
            score={analysis.score}
            details={
              <div className="space-y-3">
                <p>
                  {lang === "he" ? "חלון זמן: " : "Time span: "}
                  {analysis.spanLabel}
                </p>
                <ul className="space-y-1">
                  {analysis.groups.map((group) => (
                    <li key={group.group}>
                      {groupLabel(group.group, lang, mode)}: {group.requests} ({group.sharePct}%)
                    </li>
                  ))}
                </ul>
              </div>
            }
          />

          {analysis.agents.slice(0, 12).map((agent) => (
            <ResultCard
              key={agent.name}
              title={agent.company ? `${agent.name} · ${agent.company}` : agent.name}
              tested={cave ? "ספרנו כמה פעמים השם הזה הופיע ומה קרה לו." : "Counted requests, security actions, statuses, cache, and paths."}
              expected={cave ? "אורח טוב אמור לקבל את הדף, לא דלת סגורה." : "A wanted visitor should receive the public page."}
              why={cave ? "אם עוזר חשוב נחסם, לקוחות לא ישמעו עליכם." : "Blocked assistants cannot recommend the business."}
              found={
                cave
                  ? `${agent.requests} ביקורים, רובם קיבלו ${agent.dominantStatus ?? "?"}`
                  : `${agent.requests} requests, dominant HTTP ${agent.dominantStatus ?? "?"}, ${agent.blockedSharePct}% blocked`
              }
              score={agent.allowedSharePct}
              details={
                mode === "agent" ? (
                  <div className="space-y-1 font-mono text-xs">
                    <p>actions {JSON.stringify(agent.actions)}</p>
                    <p>status {JSON.stringify(agent.statuses)}</p>
                    <p>cache {JSON.stringify(agent.cache)}</p>
                    <p>paths {agent.topPaths.map((item) => `${item.path} (${item.count})`).join(" · ")}</p>
                  </div>
                ) : (
                  <p>
                    {agent.topPaths[0]
                      ? `${lang === "he" ? "הכי הרבה ביקשו את " : "Most requested "}${agent.topPaths[0].path}`
                      : lang === "he"
                        ? "אין נתיב בולט."
                        : "No dominant path."}
                  </p>
                )
              }
            />
          ))}

          {analysis.suspicious.map((item) => (
            <ResultCard
              key={item.kind}
              title={item.title}
              tested={cave ? "חיפשנו ביקורים חשודים או חסימות שאולי פגעו באנשים אמיתיים." : "Looked for malformed requests, spoofed browsers, and possible false positives."}
              expected={cave ? "לחסום מתחזים, לא קוראים אמיתיים." : "Stop impostors without blocking real readers."}
              why={cave ? "חסימה של אדם אמיתי פוגעת בעסק." : "False positives hide the site from real customers and assistants."}
              found={`${item.detail} (${item.count})`}
              score={item.kind === "false_positive" ? 48 : 62}
            />
          ))}

          {analysis.unseenScanAgents.length ? (
            <ResultCard
              title={cave ? "אורחים שהבדיקה חיפשה ולא הופיעו" : "Scan agents missing from the logs"}
              tested={cave ? "השווינו את רשימת הבדיקה לרשימת היומן." : "Compared live scan identities with names seen in the sample."}
              expected={cave ? "לדעת מי לא הגיע בחלון הקצר הזה." : "Know which tested agents never appeared."}
              why={cave ? "אם מישהו לא הגיע, אי אפשר לאשר מה קורה לו באמת." : "Absence in a short sample is not proof of a block."}
              found={analysis.unseenScanAgents.join(", ")}
              score={58}
            />
          ) : null}
        </>
      ) : null}

      {comparison ? (
        <>
          <ResultCard
            eyebrow={copy.comparisonTitle}
            title={
              comparison.trustVerdict === "high"
                ? cave
                  ? "אפשר לסמוך על התמונה ✅"
                  : "High trust"
                : comparison.trustVerdict === "medium"
                  ? cave
                    ? "רוב הסיפור תואם 🙂"
                    : "Medium trust"
                  : cave
                    ? "יש פערים שכדאי לבדוק ⚠️"
                    : "Low trust"
            }
            tested={cave ? "השווינו כל אורח מהבדיקה למה שהיומן ראה." : "Compared each scan prediction with the log outcome."}
            expected={cave ? "שהבדיקה והיומן יסכימו." : "Scan predictions should match real traffic."}
            why={cave ? "אם הם לא מסכימים, צריך לבדוק שוב לפני שמחליטים." : "Mismatches mean the live scan is not the full truth."}
            found={comparison.bottomLine}
            score={comparison.trustScore}
            details={
              <p>
                {comparison.matches} match · {comparison.mismatches} mismatch · {comparison.unconfirmed} cannot confirm
              </p>
            }
          />
          {comparison.agents
            .filter((agent) => agent.logRequests > 0 || agent.scanStatus != null)
            .map((agent) => (
              <ResultCard
                key={agent.agentId}
                title={`${agent.agentName} · ${agent.verdict}`}
                tested={agent.scanPredicted}
                expected={cave ? "שהיומן יאשר את מה שהבדיקה ראתה." : "Logs should confirm the scan."}
                why={cave ? "כדי לדעת אם הבדיקה צדקה." : "This is the trust check for that visitor."}
                found={agent.logsObserved}
                score={agent.verdict === "match" ? 92 : agent.verdict === "cant_confirm" ? 55 : 28}
                details={<p>{agent.note}</p>}
              />
            ))}
        </>
      ) : analysis ? (
        <p className="text-sm text-[#b7c2d4]">
          {lang === "he" ? "אין עדיין סריקה שמורה להשוואה. הריצו סריקה לאתר הזה ואז העלו יומן שוב." : "No saved scan yet to compare against."}
        </p>
      ) : null}
    </div>
  );
}
