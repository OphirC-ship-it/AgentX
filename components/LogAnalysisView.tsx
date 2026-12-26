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
          lang={lang}
          eyebrow={copy.screeningTitle}
          title={
            screening.verdict === "rejected"
              ? lang === "he"
                ? cave
                  ? "הקובץ לא עבר 🛑"
                  : "הסינון דחה את הקובץ"
                : "Screening rejected the file"
              : screening.verdict === "passed"
                ? lang === "he"
                  ? cave
                    ? "הקובץ עבר נקי ✅"
                    : "הסינון עבר"
                  : "Screening passed"
                : lang === "he"
                  ? cave
                    ? "הקובץ עבר אחרי ניקוי ✨"
                    : "הסינון עבר אחרי ניקוי"
                  : "Screening passed after cleaning"
          }
          tested={
            lang === "he"
              ? cave
                ? "בדקנו סוג קובץ, גודל, וסימנים מסוכנים בתוך הרשימה."
                : "סוג קובץ, גודל, הזרקת נוסחאות, תגיות, טקסט דמוי הוראות, ומידע אישי."
              : "File type, size, formula injection, markup, prompt-like text, and personal data."
          }
          expected={lang === "he" ? (cave ? "רק רשימת אורחים נקייה." : "נשארות רק שורות בקשה מנוקות.") : "Only cleaned request rows remain."}
          why={
            lang === "he"
              ? cave
                ? "כדי שהיומן לא יוכל להזיק לאתר או לבלבל את הבדיקה."
                : "טקסט מהיומן לא יכול להפוך לתגיות, לנוסחאות או להוראות."
              : "Log text must never become HTML, spreadsheet formulas, or instructions."
          }
          found={
            lang === "he"
              ? `נשמרו ${screening.rowsAccepted} שורות, ו-${screening.rowsRejected} נדחו.`
              : `${screening.rowsAccepted} rows kept, ${screening.rowsRejected} rejected.`
          }
          score={screening.verdict === "rejected" ? 20 : screening.verdict === "passed" ? 96 : 78}
          details={
            <ul className="space-y-2">
              {screening.findings.map((finding) => (
                <li key={finding.code}>
                  {lang === "he" ? hebrewFinding(finding.code, finding.message) : finding.message} ({finding.count})
                </li>
              ))}
              {screening.droppedPersonalFields.length ? (
                <li>
                  {lang === "he" ? "שדות אישיים שהוסרו: " : "Dropped personal fields: "}
                  {screening.droppedPersonalFields.join(", ")}
                </li>
              ) : (
                <li>{lang === "he" ? (cave ? "לא נשמרו כתובות מזהות של מבקרים." : "לא נשמרו כתובות IP.") : "IP addresses were not stored."}</li>
              )}
            </ul>
          }
        />
      ) : null}

      {analysis ? (
        <>
          <ResultCard
            lang={lang}
            eyebrow={copy.analysisTitle}
            title={
              lang === "he"
                ? cave
                  ? `ראינו ${analysis.sampleSize} ביקורים 👀`
                  : `נותחו ${analysis.sampleSize} בקשות`
                : `${analysis.sampleSize} requests analyzed`
            }
            tested={
              lang === "he"
                ? cave
                  ? "ספרנו מי בא, מי נחסם, ולאן הלכו."
                  : "סווגו שמות מבקרים, סטטוס, מטמון, נתיבים ופעולות אבטחה."
                : "Classified user agents, status, cache, paths, and security actions."
            }
            expected={lang === "he" ? (cave ? "להבין מי באמת מגיע לאתר." : "תמונה ברורה של התנועה האמיתית ליד הסריקה.") : "A clear picture of real traffic beside the scan."}
            why={lang === "he" ? (cave ? "הבדיקה לבד לא רואה את כל האורחים האמיתיים." : "סריקה חיה לא רואה כל מבקר אמיתי.") : "A live scan cannot see every real visitor."}
            found={lang === "he" ? hebrewCaveat(analysis.sampleSize, analysis.spanMs) : analysis.caveat}
            score={analysis.score}
            details={
              <div className="space-y-3">
                <p>
                  {lang === "he" ? "חלון זמן: " : "Time span: "}
                  {lang === "he" ? hebrewSpan(analysis.spanMs) : analysis.spanLabel}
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
              lang={lang}
              key={agent.name}
              title={agent.company ? `${agent.name} · ${agent.company}` : agent.name}
              tested={
                lang === "he"
                  ? cave
                    ? "ספרנו כמה פעמים השם הזה הופיע ומה קרה לו."
                    : "נספרו בקשות, פעולות אבטחה, סטטוסים, מטמון ונתיבים."
                  : "Counted requests, security actions, statuses, cache, and paths."
              }
              expected={lang === "he" ? (cave ? "אורח טוב אמור לקבל את הדף, לא דלת סגורה." : "מבקר רצוי אמור לקבל את הדף הציבורי.") : "A wanted visitor should receive the public page."}
              why={lang === "he" ? (cave ? "אם עוזר חשוב נחסם, לקוחות לא ישמעו עליכם." : "עוזרים חסומים לא יכולים להמליץ על העסק.") : "Blocked assistants cannot recommend the business."}
              found={
                lang === "he"
                  ? `${agent.requests} ביקורים, רובם עם סטטוס ${agent.dominantStatus ?? "?"}, ${agent.blockedSharePct}% נחסמו`
                  : `${agent.requests} requests, dominant HTTP ${agent.dominantStatus ?? "?"}, ${agent.blockedSharePct}% blocked`
              }
              score={agent.allowedSharePct}
              details={
                mode === "agent" ? (
                  <div className="space-y-1 font-mono text-xs" dir="ltr">
                    <p>{lang === "he" ? "פעולות" : "actions"} {JSON.stringify(agent.actions)}</p>
                    <p>{lang === "he" ? "סטטוס" : "status"} {JSON.stringify(agent.statuses)}</p>
                    <p>{lang === "he" ? "מטמון" : "cache"} {JSON.stringify(agent.cache)}</p>
                    <p>{lang === "he" ? "נתיבים" : "paths"} {agent.topPaths.map((item) => `${item.path} (${item.count})`).join(" · ")}</p>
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
              lang={lang}
              key={item.kind}
              title={lang === "he" ? hebrewSuspiciousTitle(item.kind, item.title) : item.title}
              tested={
                lang === "he"
                  ? cave
                    ? "חיפשנו ביקורים חשודים או חסימות שאולי פגעו באנשים אמיתיים."
                    : "חיפשנו בקשות שבורות, דפדפנים מזויפים, וחסימות שאולי פגעו בקוראים אמיתיים."
                  : "Looked for malformed requests, spoofed browsers, and possible false positives."
              }
              expected={lang === "he" ? (cave ? "לחסום מתחזים, לא קוראים אמיתיים." : "לעצור מתחזים בלי לחסום קוראים אמיתיים.") : "Stop impostors without blocking real readers."}
              why={lang === "he" ? (cave ? "חסימה של אדם אמיתי פוגעת בעסק." : "חסימת שווא מסתירה את האתר מלקוחות ומעוזרים אמיתיים.") : "False positives hide the site from real customers and assistants."}
              found={lang === "he" ? `${hebrewSuspiciousDetail(item.kind, item.detail)} (${item.count})` : `${item.detail} (${item.count})`}
              score={item.kind === "false_positive" ? 48 : 62}
            />
          ))}

          {analysis.unseenScanAgents.length ? (
            <ResultCard
              lang={lang}
              title={lang === "he" ? (cave ? "אורחים שהבדיקה חיפשה ולא הופיעו" : "סוכני סריקה שלא הופיעו ביומן") : "Scan agents missing from the logs"}
              tested={lang === "he" ? (cave ? "השווינו את רשימת הבדיקה לרשימת היומן." : "הושוו זהויות הסריקה לשמות שנראו בדגימה.") : "Compared live scan identities with names seen in the sample."}
              expected={lang === "he" ? (cave ? "לדעת מי לא הגיע בחלון הקצר הזה." : "לדעת אילו סוכנים שנבדקו לא הופיעו.") : "Know which tested agents never appeared."}
              why={lang === "he" ? (cave ? "אם מישהו לא הגיע, אי אפשר לאשר מה קורה לו באמת." : "היעדר בדגימה קצרה אינו הוכחה לחסימה.") : "Absence in a short sample is not proof of a block."}
              found={analysis.unseenScanAgents.join(", ")}
              score={58}
            />
          ) : null}
        </>
      ) : null}

      {comparison ? (
        <>
          <ResultCard
            lang={lang}
            eyebrow={copy.comparisonTitle}
            title={
              comparison.trustVerdict === "high"
                ? lang === "he"
                  ? cave
                    ? "אפשר לסמוך על התמונה ✅"
                    : "אמון גבוה"
                  : "High trust"
                : comparison.trustVerdict === "medium"
                  ? lang === "he"
                    ? cave
                      ? "רוב הסיפור תואם 🙂"
                      : "אמון בינוני"
                    : "Medium trust"
                  : lang === "he"
                    ? cave
                      ? "יש פערים שכדאי לבדוק ⚠️"
                      : "אמון נמוך"
                    : "Low trust"
            }
            tested={lang === "he" ? (cave ? "השווינו כל אורח מהבדיקה למה שהיומן ראה." : "הושוותה כל תחזית סריקה לתוצאה ביומן.") : "Compared each scan prediction with the log outcome."}
            expected={lang === "he" ? (cave ? "שהבדיקה והיומן יסכימו." : "תחזיות הסריקה צריכות להתאים לתנועה האמיתית.") : "Scan predictions should match real traffic."}
            why={lang === "he" ? (cave ? "אם הם לא מסכימים, צריך לבדוק שוב לפני שמחליטים." : "פערים אומרים שהסריקה החיה היא לא כל האמת.") : "Mismatches mean the live scan is not the full truth."}
            found={lang === "he" ? hebrewBottomLine(comparison.trustVerdict) : comparison.bottomLine}
            score={comparison.trustScore}
            details={
              <p>
                {lang === "he"
                  ? `${comparison.matches} תואמים · ${comparison.mismatches} פערים · ${comparison.unconfirmed} בלי אישור`
                  : `${comparison.matches} match · ${comparison.mismatches} mismatch · ${comparison.unconfirmed} cannot confirm`}
              </p>
            }
          />
          {comparison.agents
            .filter((agent) => agent.logRequests > 0 || agent.scanStatus != null)
            .map((agent) => (
              <ResultCard
                lang={lang}
                key={agent.agentId}
                title={`${agent.agentName} · ${lang === "he" ? hebrewVerdict(agent.verdict) : agent.verdict}`}
                tested={lang === "he" ? hebrewScanPredicted(agent) : agent.scanPredicted}
                expected={lang === "he" ? (cave ? "שהיומן יאשר את מה שהבדיקה ראתה." : "היומן אמור לאשר את הסריקה.") : "Logs should confirm the scan."}
                why={lang === "he" ? (cave ? "כדי לדעת אם הבדיקה צדקה." : "זו בדיקת האמון למבקר הזה.") : "This is the trust check for that visitor."}
                found={
                  lang === "he"
                    ? `${agent.logRequests} בקשות, רוב הסטטוסים ${agent.logDominantStatus ?? "לא ידוע"}`
                    : agent.logsObserved
                }
                score={agent.verdict === "match" ? 92 : agent.verdict === "cant_confirm" ? 55 : 28}
                details={<p>{lang === "he" ? hebrewNote(agent.verdict) : agent.note}</p>}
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

function hebrewFinding(code: string, fallback: string): string {
  const map: Record<string, string> = {
    formula: "נוטרלו תאים שנראים כמו נוסחה.",
    markup: "הוסרו תגיות או סקריפטים משדות היומן.",
    prompt: "נוטרל טקסט שנראה כמו הוראה, כדי שהיומן לא יוכל לכוון את הניתוח.",
    truncated: "שדות ארוכים מדי קוצרו.",
    personal_data: "כתובות מזהות ושדות אישיים אחרים הוסרו ולא נשמרו.",
    pii_in_fields: "כתובות מזהות בתוך שדות הוסתרו.",
    row_cap: "נשמרו רק השורות הראשונות לפי המגבלה.",
    malformed_rows: "חלק מהשורות היו חסרות או שבורות ודולגו.",
  };
  return map[code] ?? fallback;
}

function hebrewSpan(spanMs: number | null): string {
  if (spanMs == null) return "חלון זמן לא ידוע";
  const minutes = Math.max(1, Math.round(spanMs / 60000));
  if (minutes < 120) return `${minutes} דקות`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} שעות`;
  return `${Math.round(hours / 24)} ימים`;
}

function hebrewCaveat(sampleSize: number, spanMs: number | null): string {
  const span = hebrewSpan(spanMs);
  if (sampleSize < 200) return `זו דגימה קטנה של ${sampleSize} בקשות לאורך ${span}. כדאי לקרוא אותה כתמונת מצב, לא כיום מלא.`;
  if (spanMs != null && spanMs < 30 * 60 * 1000) {
    return `אלה ${sampleSize} בקשות לאורך ${span} בלבד. חלון קצר עלול לפספס עוזרים שקטים יותר.`;
  }
  return `אלה ${sampleSize} בקשות לאורך ${span}. אפשר להשתמש בהן כבדיקת תנועה אמיתית ליד הסריקה.`;
}

function hebrewBottomLine(verdict: "high" | "medium" | "low"): string {
  if (verdict === "high") return "הסריקה והתנועה האמיתית מספרות אותו סיפור. אפשר לסמוך על התמונה.";
  if (verdict === "medium") return "הסריקה והיומן מסכימים ברוב המקומות, עם כמה פערים.";
  return "הסריקה והיומן לא מסכימים במקומות חשובים. כדאי לבדוק שוב לפני שמחליטים.";
}

function hebrewVerdict(verdict: string): string {
  if (verdict === "match") return "תואם";
  if (verdict === "mismatch") return "פער";
  return "אי אפשר לאשר";
}

function hebrewScanPredicted(agent: { scanStatus: number | null; scanBlocked: boolean | null; scanChallenge: boolean | null }): string {
  if (agent.scanStatus === 0) return "הסריקה לא הצליחה לסיים את הביקור.";
  if (agent.scanChallenge) return `הסריקה ראתה דף בדיקה (${agent.scanStatus ?? "?"}).`;
  if (agent.scanBlocked || (agent.scanStatus != null && agent.scanStatus >= 400)) return `הסריקה ראתה חסימה (${agent.scanStatus ?? "?"}).`;
  if (agent.scanStatus != null && agent.scanStatus >= 300) return `הסריקה ראתה הפניה (${agent.scanStatus}).`;
  if (agent.scanStatus != null) return `הסריקה ראתה סטטוס ${agent.scanStatus}.`;
  return "הסריקה סימנה את המבקר הזה.";
}

function hebrewNote(verdict: string): string {
  if (verdict === "match") return "הסריקה והיומן מספרים אותו דבר על המבקר הזה.";
  if (verdict === "mismatch") return "הסריקה והיומן לא מסכימים על המבקר הזה.";
  return "המבקר הזה לא הופיע בדגימת היומן, או שהיומן מעורב מדי.";
}

function hebrewSuspiciousTitle(kind: string, fallback: string): string {
  if (kind === "malformed") return "כתובות דף שבורות";
  if (kind === "false_positive") return "ביקורים שנראו כמו דפדפן ונחסמו";
  if (kind === "spoofed") return "דפדפנים מזויפים או ישנים";
  if (kind === "empty_ua") return "ביקורים בלי שם";
  return fallback;
}

function hebrewSuspiciousDetail(kind: string, fallback: string): string {
  if (kind === "malformed") return "חלק מהבקשות הדביקו רשימת גדלי תמונה לתוך הכתובת. אלה בקשות שבורות, לא קוראים אמיתיים.";
  if (kind === "false_positive") return "חלק מהביקורים נראו כמו דפדפן רגיל ובכל זאת נחסמו. ייתכן שחלקם קוראים אמיתיים.";
  if (kind === "spoofed") return "הביקורים האלה השתמשו בשמות דפדפן ישנים או חסרים, שטלפונים ומחשבים אמיתיים כמעט לא שולחים.";
  if (kind === "empty_ua") return "כמה בקשות הגיעו בלי שם מבקר בכלל.";
  return fallback;
}
