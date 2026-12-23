"use client";

import type { ReportLang, ReportMode } from "@/lib/report-mode";

export function ModeToggle({
  mode,
  lang,
  onChange,
}: {
  mode: ReportMode;
  lang: ReportLang;
  onChange: (mode: ReportMode) => void;
}) {
  return (
    <div className="mode-toggle" role="tablist" aria-label={lang === "he" ? "בחירת מצב תצוגה" : "Choose report mode"}>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "agent"}
        className={`mode-toggle-btn ${mode === "agent" ? "mode-toggle-btn-active" : ""}`}
        onClick={() => onChange("agent")}
      >
        <span aria-hidden="true">🧑‍🚀</span>
        <span>
          <strong>מצב סוכן</strong>
          <small>Agent mode</small>
        </span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "caveman"}
        className={`mode-toggle-btn ${mode === "caveman" ? "mode-toggle-btn-active mode-toggle-btn-caveman" : ""}`}
        onClick={() => onChange("caveman")}
      >
        <span aria-hidden="true">🪨</span>
        <span>
          <strong>מצב איש מערות</strong>
          <small>Caveman mode</small>
        </span>
      </button>
    </div>
  );
}
