import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, type RGB } from "pdf-lib";
import { hostnameOf } from "@/lib/audit-report";
import { resolveAuditDepth } from "@/lib/audit-depth";
import {
  buildAssistantGlance,
  buildExecutiveVerdict,
  buildItTickets,
  buildSpotlightActions,
  cleanPageName,
  journeyHumanStatus,
} from "@/lib/executive-report";
import { sanitizePdfText } from "@/lib/http-security";
import type { PdfFontBytes } from "@/lib/pdf-fonts";
import type { AuditPillarStatus, DifferentialProbe, ScanRecord } from "@/lib/types";

export type PdfBrandAssets = {
  logoDataUrl?: string | null;
  campfireDataUrl?: string | null;
  heroDataUrl?: string | null;
  fonts?: PdfFontBytes | null;
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 26;
const FOOTER_H = 30;
const CONTENT_BOTTOM = PAGE_H - FOOTER_H - 14;

const BG = hex("#060913");
const BG_FOOTER = hex("#0B1120");
const CARD = hex("#0F172A");
const CARD_ALT = hex("#111C33");
const LINE = hex("#1E293B");
const CYAN = hex("#22D3EE");
const VIOLET = hex("#8B5CF6");
const EMERALD = hex("#10B981");
const AMBER = hex("#F59E0B");
const ROSE = hex("#FB7185");
const TEXT = hex("#F8FAFC");
const MUTED = hex("#94A3B8");
const DIM = hex("#64748B");

type Fonts = {
  regular: PDFFont;
  semibold: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
  hebrew: PDFFont;
  charset: {
    regular: Set<number>;
    semibold: Set<number>;
    bold: Set<number>;
    mono: Set<number>;
    hebrew: Set<number>;
  };
};

type Cursor = {
  doc: PDFDocument;
  page: PDFPage;
  fonts: Fonts;
  y: number;
  domain: string;
  date: string;
  logo: PDFImage | null;
  headerLabel: string;
};

export function pdfFileName(url: string, createdAt: string): string {
  const host = hostnameOf(url).replace(/[^a-z0-9.-]+/gi, "-") || "site";
  const day = createdAt.slice(0, 10) || new Date().toISOString().slice(0, 10);
  return `agentx-audit-${host}-${day}.pdf`;
}

export async function buildAuditPdf(scan: ScanRecord, assets: PdfBrandAssets = {}): Promise<Uint8Array> {
  if (!assets.fonts) throw new Error("PDF fonts are required.");
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = await embedFonts(doc, assets.fonts);
  const logo = await embedImage(doc, assets.logoDataUrl);
  const art = await embedImage(doc, assets.campfireDataUrl || assets.heroDataUrl);
  const domain = hostnameOf(scan.url);
  const cursor: Cursor = {
    doc,
    page: addPage(doc),
    fonts,
    y: 0,
    domain,
    date: scan.createdAt.slice(0, 10),
    logo,
    headerLabel: "AGENTX  //  AI READINESS REPORT",
  };

  drawCover(cursor, scan, art);
  drawParityJourneyActions(cursor, scan);
  drawAppendix(cursor, scan);
  stampFooters(doc, fonts, domain);
  return doc.save();
}

export function pdfLooksValid(bytes: Uint8Array): boolean {
  const header = String.fromCharCode(...bytes.slice(0, 5));
  return header === "%PDF-" && bytes.byteLength > 200;
}

async function embedFonts(doc: PDFDocument, bytes: PdfFontBytes): Promise<Fonts> {
  const regular = await doc.embedFont(bytes.regular, { subset: true });
  const semibold = await doc.embedFont(bytes.semibold, { subset: true });
  const bold = await doc.embedFont(bytes.bold, { subset: true });
  const mono = await doc.embedFont(bytes.mono, { subset: true });
  const hebrew = await doc.embedFont(bytes.hebrew, { subset: true });
  return {
    regular,
    semibold,
    bold,
    mono,
    hebrew,
    charset: {
      regular: new Set(regular.getCharacterSet()),
      semibold: new Set(semibold.getCharacterSet()),
      bold: new Set(bold.getCharacterSet()),
      mono: new Set(mono.getCharacterSet()),
      hebrew: new Set(hebrew.getCharacterSet()),
    },
  };
}

function drawCover(cursor: Cursor, scan: ScanRecord, art: PDFImage | null) {
  drawHeader(cursor);
  const verdict = buildExecutiveVerdict(scan);
  const depth = resolveAuditDepth(scan);
  const score = Math.max(0, Math.min(100, Math.round(scan.overallScore)));
  const tier = score >= 80 ? "AGENT READY" : score >= 55 ? "PARTIAL" : "AT RISK";
  const tierColor = score >= 80 ? EMERALD : score >= 55 ? AMBER : ROSE;

  roundRect(cursor.page, MARGIN, 54, PAGE_W - MARGIN * 2, 178, 16, CARD, LINE);
  text(cursor, "TARGET DOMAIN", MARGIN + 18, 72, 7, cursor.fonts.semibold, CYAN, 220);
  text(cursor, cursor.domain, MARGIN + 18, 92, 18, cursor.fonts.bold, TEXT, 230);
  wrapText(cursor, scan.readiness?.oneLinerEn || verdict, MARGIN + 18, 116, 228, 10, cursor.fonts.regular, MUTED, 13, 4);
  text(cursor, `SCAN  ${cursor.date}   ·   ${scan.latencyMs} MS`, MARGIN + 18, 206, 7.5, cursor.fonts.mono, DIM, 228);

  const getIn = Math.max(0, Math.min(100, Math.round(scan.getInScore ?? scan.readiness?.getIn ?? score)));
  const action = Math.max(0, Math.min(100, Math.round(scan.actionScore ?? scan.readiness?.action ?? score)));
  drawGauge(cursor, 300, 128, getIn, "GET IN", getIn >= 70 ? EMERALD : getIn >= 50 ? AMBER : ROSE);
  text(cursor, `DO THINGS  ${action}`, 268, 214, 8, cursor.fonts.semibold, TEXT, 90);
  text(cursor, `COMBINED  ${score}  ${tier}`, 268, 226, 7, cursor.fonts.regular, tierColor, 120);
  drawHeroArt(cursor, art);

  const tiles = [
    ["LIVE CHECKS", String(depth?.strip.liveChecks ?? 0)],
    ["IDENTITIES", String(depth?.strip.identitiesSimulated ?? 0)],
    ["REPEAT VISITS", String(depth?.strip.repeatVisits ?? 0)],
    ["PAGES WALKED", String(depth?.strip.internalPagesWalked ?? 0)],
    ["SSL / DNS NODES", String(depth?.strip.dnsSslNodesVerified ?? 0)],
  ];
  const gap = 6;
  const tileW = (PAGE_W - MARGIN * 2 - gap * 4) / 5;
  tiles.forEach((tile, index) => {
    const x = MARGIN + index * (tileW + gap);
    roundRect(cursor.page, x, 244, tileW, 64, 12, CARD_ALT, LINE);
    cursor.page.drawRectangle({
      x: x + 12,
      y: PAGE_H - 252,
      width: 18,
      height: 2,
      color: CYAN,
    });
    text(cursor, tile[1], x + 12, 274, 18, cursor.fonts.bold, TEXT, tileW - 20);
    text(cursor, tile[0], x + 12, 294, 6.5, cursor.fonts.semibold, MUTED, tileW - 18);
  });

  text(cursor, "WHAT WE TESTED  &  WHAT WE FOUND", MARGIN, 328, 8, cursor.fonts.semibold, CYAN, 420);
  let y = 338;
  const pillars = depth?.pillars ?? [];
  if (!pillars.length) {
    roundRect(cursor.page, MARGIN, y, PAGE_W - MARGIN * 2, 48, 12, CARD, LINE);
    text(cursor, "Audit depth was not recorded for this scan.", MARGIN + 14, y + 28, 9, cursor.fonts.regular, MUTED, 480);
    return;
  }
  for (const pillar of pillars) {
    roundRect(cursor.page, MARGIN, y, PAGE_W - MARGIN * 2, 72, 12, CARD, LINE);
    cursor.page.drawRectangle({
      x: MARGIN,
      y: PAGE_H - y - 72,
      width: 3,
      height: 72,
      color: statusColor(pillar.status),
    });
    text(cursor, pillar.label, MARGIN + 16, y + 16, 9.5, cursor.fonts.semibold, TEXT, 360);
    drawPill(cursor, pillar.status.toUpperCase(), PAGE_W - MARGIN - 14, y + 8, statusColor(pillar.status), true);
    wrapText(cursor, `Tested   ${pillar.tested}`, MARGIN + 16, y + 34, PAGE_W - MARGIN * 2 - 32, 7.5, cursor.fonts.regular, MUTED, 10, 2);
    wrapText(cursor, `Found   ${pillar.found}`, MARGIN + 16, y + 54, PAGE_W - MARGIN * 2 - 32, 7.5, cursor.fonts.regular, TEXT, 10, 2);
    y += 78;
  }
}

function drawHeroArt(cursor: Cursor, art: PDFImage | null) {
  const x = 412;
  const y = 68;
  const w = 140;
  const h = 150;
  roundRect(cursor.page, x, y, w, h, 14, CARD_ALT, hex("#164E63"));
  if (!art) {
    text(cursor, "McCANN DIGITAL", x + 16, y + 78, 8, cursor.fonts.semibold, CYAN, w - 28);
    return;
  }
  const pad = 8;
  const scale = Math.min((w - pad * 2) / art.width, (h - 34) / art.height);
  const dw = art.width * scale;
  const dh = art.height * scale;
  cursor.page.drawImage(art, {
    x: x + (w - dw) / 2,
    y: PAGE_H - y - h + 26 + (h - 34 - dh) / 2,
    width: dw,
    height: dh,
  });
  cursor.page.drawRectangle({
    x: x + 1,
    y: PAGE_H - y - h + 1,
    width: w - 2,
    height: 28,
    color: BG,
    opacity: 0.55,
  });
  text(cursor, "McCANN DIGITAL", x + 12, y + h - 12, 7, cursor.fonts.semibold, TEXT, w - 24);
}

function drawParityJourneyActions(cursor: Cursor, scan: ScanRecord) {
  cursor.headerLabel = "AI PARITY, JOURNEY  &  ACTION PLAN";
  newPage(cursor);
  text(cursor, "AI IDENTITY AND CONTENT PARITY", MARGIN, cursor.y, 8, cursor.fonts.semibold, CYAN, 420);
  cursor.y += 14;

  const cards = identityCards(scan);
  const colW = (PAGE_W - MARGIN * 2 - 8) / 2;
  cards.forEach((card, index) => {
    const col = index % 2;
    if (col === 0) ensure(cursor, 58);
    const x = MARGIN + col * (colW + 8);
    const y = cursor.y;
    roundRect(cursor.page, x, y, colW, 52, 11, CARD, LINE);
    text(cursor, card.name, x + 12, y + 16, 9, cursor.fonts.semibold, TEXT, colW - 118);
    drawPill(cursor, card.label, x + colW - 12, y + 8, verdictColor(card.verdict), true);
    text(
      cursor,
      card.parity === card.policy ? card.policy : `${card.policy}   ·   ${card.parity}`,
      x + 12,
      y + 32,
      7.5,
      cursor.fonts.regular,
      MUTED,
      colW - 24,
    );
    const barX = x + 12;
    const barW = colW - 24;
    roundRect(cursor.page, barX, y + 40, barW, 5, 2.5, LINE, LINE);
    cursor.page.drawRectangle({
      x: barX,
      y: PAGE_H - y - 45,
      width: Math.max(4, (barW * card.parityPct) / 100),
      height: 5,
      color: verdictColor(card.verdict),
    });
    if (col === 1 || index === cards.length - 1) cursor.y += 58;
  });

  const markdown = scan.reliability?.markdownProbe ?? scan.signals?.reliability?.markdownProbe ?? null;
  ensure(cursor, 36);
  roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 30, 10, CARD_ALT, LINE);
  const mdNative = markdown?.verdict === "markdown_native" || Boolean(scan.reliability?.discovery.markdownNegotiation.servedMarkdown);
  text(
    cursor,
    mdNative ? "MARKDOWN NEGOTIATION   ·   SERVED FOR AGENTS" : "MARKDOWN NEGOTIATION   ·   HTML FALLBACK",
    MARGIN + 14,
    cursor.y + 19,
    8,
    cursor.fonts.semibold,
    mdNative ? EMERALD : MUTED,
    360,
  );
  drawPill(cursor, mdNative ? "MARKDOWN" : "OPTIONAL", PAGE_W - MARGIN - 14, cursor.y + 8, mdNative ? EMERALD : DIM, true);
  cursor.y += 42;

  text(cursor, "LIVE MULTI-STEP JOURNEY", MARGIN, cursor.y, 8, cursor.fonts.semibold, CYAN, 420);
  cursor.y += 14;
  const steps = scan.journey?.steps ?? [];
  if (!steps.length) {
    ensure(cursor, 36);
    roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 32, 10, CARD, LINE);
    text(cursor, "A live browsing check was not recorded.", MARGIN + 14, cursor.y + 20, 9, cursor.fonts.regular, MUTED, 480);
    cursor.y += 44;
  } else {
    ensure(cursor, 86);
    const shown = steps.slice(0, 4);
    const nodeGap = 16;
    const nodeW = (PAGE_W - MARGIN * 2 - nodeGap * (shown.length - 1)) / shown.length;
    shown.forEach((step, index) => {
      const x = MARGIN + index * (nodeW + nodeGap);
      const status = journeyHumanStatus(step);
      const color = status === "Smooth" ? EMERALD : status === "Dead end" ? AMBER : ROSE;
      roundRect(cursor.page, x, cursor.y, nodeW, 70, 12, CARD, LINE);
      text(cursor, index === 0 ? "HOMEPAGE" : `STEP ${index}`, x + 10, cursor.y + 14, 6.5, cursor.fonts.semibold, CYAN, nodeW - 20);
      drawLabel(cursor, cleanPageName(step.label), x + 10, cursor.y + 30, 8.5, cursor.fonts.semibold, TEXT, nodeW - 20);
      text(cursor, status.toUpperCase(), x + 10, cursor.y + 46, 7.5, cursor.fonts.semibold, color, nodeW - 20);
      text(
        cursor,
        `${step.buttons.length} buttons  ·  ${step.forms.length} forms`,
        x + 10,
        cursor.y + 60,
        6.5,
        cursor.fonts.regular,
        MUTED,
        nodeW - 20,
      );
      if (index < shown.length - 1) {
        const midY = PAGE_H - cursor.y - 35;
        cursor.page.drawLine({
          start: { x: x + nodeW + 2, y: midY },
          end: { x: x + nodeW + nodeGap - 2, y: midY },
          thickness: 1.4,
          color: CYAN,
        });
      }
    });
    cursor.y += 82;
  }

  if (scan.museReady) {
    ensure(cursor, 92);
    roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 84, 12, CARD, LINE);
    text(cursor, "READY FOR MUSE", MARGIN + 14, cursor.y + 16, 8, cursor.fonts.semibold, CYAN, 200);
    wrapText(cursor, scan.museReady.verdict, MARGIN + 14, cursor.y + 32, PAGE_W - MARGIN * 2 - 28, 8, cursor.fonts.regular, TEXT, 10, 2);
    wrapText(cursor, scan.museReady.shortInstruction, MARGIN + 14, cursor.y + 54, PAGE_W - MARGIN * 2 - 28, 7.5, cursor.fonts.regular, MUTED, 10, 2);
    cursor.y += 94;
  }

  text(cursor, "PRIORITY ACTION PLAN", MARGIN, cursor.y, 8, cursor.fonts.semibold, CYAN, 420);
  cursor.y += 14;
  buildSpotlightActions(scan).forEach((action, index) => {
    ensure(cursor, 70);
    roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 64, 12, CARD, LINE);
    roundRect(cursor.page, MARGIN + 12, cursor.y + 16, 28, 28, 8, CARD_ALT, CYAN);
    text(cursor, String(index + 1).padStart(2, "0"), MARGIN + 18, cursor.y + 35, 10, cursor.fonts.bold, CYAN, 20);
    text(cursor, action.title, MARGIN + 50, cursor.y + 20, 10, cursor.fonts.semibold, TEXT, 340);
    drawPill(
      cursor,
      action.impact.toUpperCase(),
      PAGE_W - MARGIN - 14,
      cursor.y + 10,
      action.impact === "High impact" ? AMBER : EMERALD,
      true,
    );
    wrapText(cursor, executiveActionSummary(action.impact), MARGIN + 50, cursor.y + 36, 470, 8, cursor.fonts.regular, MUTED, 10, 1);
    wrapText(cursor, handoffLine(action.ticket), MARGIN + 50, cursor.y + 50, 470, 7.5, cursor.fonts.mono, DIM, 10, 1);
    cursor.y += 72;
  });
}

function drawAppendix(cursor: Cursor, scan: ScanRecord) {
  cursor.headerLabel = "TECHNICAL APPENDIX  //  IT EVIDENCE";
  newPage(cursor);
  const reliability = scan.reliability ?? scan.signals?.reliability ?? null;
  const depth = resolveAuditDepth(scan);

  section(cursor, "DIFFERENTIAL PROBE MATRIX");
  if (!reliability) {
    emptyCard(cursor, "No differential probe matrix was recorded for this scan.");
  } else {
    matrixHeader(cursor);
    for (const probe of [...reliability.probes, reliability.markdownProbe].filter((item): item is DifferentialProbe => Boolean(item))) {
      ensure(cursor, 28);
      roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 24, 8, CARD, LINE);
      text(cursor, probe.name, MARGIN + 10, cursor.y + 16, 7.5, cursor.fonts.semibold, TEXT, 130);
      text(cursor, probe.declaredPolicy, MARGIN + 148, cursor.y + 16, 7, cursor.fonts.mono, MUTED, 70);
      drawStatusCode(cursor, probe.fingerprint.status, MARGIN + 230, cursor.y + 5);
      text(cursor, `${probe.similarityPct ?? "n/a"}%`, MARGIN + 300, cursor.y + 16, 7.5, cursor.fonts.mono, TEXT, 40);
      drawPill(cursor, verdictLabel(probe.verdict), PAGE_W - MARGIN - 10, cursor.y + 5, verdictColor(probe.verdict), true);
      cursor.y += 28;
    }
  }

  section(cursor, "VISIT #1 VS VISIT #2");
  if (!reliability?.repeats.length) {
    emptyCard(cursor, "No repeat-visit panel was recorded.");
  } else {
    for (const repeat of reliability.repeats) {
      ensure(cursor, 52);
      roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 46, 10, CARD, LINE);
      text(cursor, repeat.identity, MARGIN + 12, cursor.y + 16, 8.5, cursor.fonts.semibold, TEXT, 220);
      drawPill(cursor, repeatLabel(repeat.verdict), PAGE_W - MARGIN - 12, cursor.y + 8, repeatColor(repeat.verdict), true);
      text(
        cursor,
        `VISIT 1  HTTP ${repeat.visit1.status}    VISIT 2  HTTP ${repeat.visit2.status}    ${repeat.visit1VsVisit2SimilarityPct}% MATCH    COOKIE ${
          repeat.visit1.setCookie ? "SET" : "NONE"
        }    DRIFT ${repeat.latencyDeltaMs} MS`,
        MARGIN + 12,
        cursor.y + 34,
        7,
        cursor.fonts.mono,
        MUTED,
        PAGE_W - MARGIN * 2 - 24,
      );
      cursor.y += 52;
    }
  }

  section(cursor, "MCP AND MARKDOWN DISCOVERY");
  if (!reliability) {
    emptyCard(cursor, "No discovery signals were recorded.");
  } else {
    discoveryRow(
      cursor,
      "Accept: text/markdown",
      reliability.discovery.markdownNegotiation.servedMarkdown ? "SERVED" : "FALLBACK",
      reliability.discovery.markdownNegotiation.contentType || "No Markdown content type",
      reliability.discovery.markdownNegotiation.servedMarkdown ? EMERALD : MUTED,
    );
    for (const item of reliability.discovery.markdownAlternates) {
      discoveryRow(cursor, item.href, item.present ? "PRESENT" : "NOT FOUND", item.source, item.present ? EMERALD : DIM);
    }
    for (const item of reliability.discovery.mcpEndpoints) {
      discoveryRow(cursor, item.url, item.present ? "PRESENT" : "NOT FOUND", item.via, item.present ? EMERALD : DIM);
    }
    for (const header of reliability.discovery.linkHeaders) {
      discoveryRow(cursor, header, "LINK", "Response header", CYAN);
    }
  }

  section(cursor, "AUDIT DEPTH AND EVIDENCE LEDGER");
  if (!depth?.ledger.length) {
    emptyCard(cursor, "No evidence ledger was recorded.");
  } else {
    for (const row of depth.ledger) {
      ensure(cursor, 36);
      roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 32, 8, CARD, LINE);
      text(cursor, row.layer, MARGIN + 10, cursor.y + 13, 7, cursor.fonts.semibold, CYAN, 160);
      text(cursor, row.target, MARGIN + 176, cursor.y + 13, 7, cursor.fonts.mono, TEXT, 250);
      text(cursor, String(row.count), PAGE_W - MARGIN - 86, cursor.y + 13, 7, cursor.fonts.mono, MUTED, 24);
      drawPill(cursor, ledgerLabel(row.status), PAGE_W - MARGIN - 10, cursor.y + 6, ledgerColor(row.status), true);
      text(cursor, row.finding, MARGIN + 10, cursor.y + 25, 6.5, cursor.fonts.regular, MUTED, PAGE_W - MARGIN * 2 - 20);
      cursor.y += 36;
    }
  }

  const pools = [scan.diagnostics?.tlsPool, scan.diagnostics?.wwwTlsPool].filter(Boolean);
  if (pools.length) {
    section(cursor, "MULTI-IP DNS / TLS");
    for (const pool of pools) {
      if (!pool) continue;
      emptyCard(
        cursor,
        pool.diagnosis?.impactSummary || `${pool.hostname}: ${pool.healthyIps}/${pool.totalIps} nodes healthy`,
      );
      for (const row of pool.results) {
        ensure(cursor, 28);
        roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 24, 8, CARD, LINE);
        text(cursor, row.ip, MARGIN + 10, cursor.y + 16, 7.5, cursor.fonts.mono, TEXT, 118);
        drawPill(cursor, row.status.replaceAll("_", " ").toUpperCase(), MARGIN + 136, cursor.y + 5, row.status === "ok" ? EMERALD : ROSE, false);
        text(cursor, row.subjectCN || "n/a", MARGIN + 250, cursor.y + 16, 7, cursor.fonts.mono, MUTED, 100);
        text(cursor, row.errorDetail || "Certificate matches host", MARGIN + 354, cursor.y + 16, 6.5, cursor.fonts.regular, DIM, 170);
        cursor.y += 28;
      }
      if (pool.diagnosis?.verificationCommand) {
        cursor.y += 4;
        wrapMono(cursor, pool.diagnosis.verificationCommand);
      }
    }
  }

  const tickets = buildItTickets(scan).slice(0, 8);
  if (tickets.length) {
    section(cursor, "IT HANDOFF TICKETS");
    for (const ticket of tickets) {
      ensure(cursor, 58);
      roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 52, 10, CARD, LINE);
      text(cursor, ticket.title, MARGIN + 12, cursor.y + 16, 8.5, cursor.fonts.semibold, TEXT, 360);
      drawPill(cursor, ticket.bucket.toUpperCase(), PAGE_W - MARGIN - 12, cursor.y + 8, ticket.bucket === "Fix This Week" ? AMBER : CYAN, true);
      text(cursor, `${ticket.owner}   ·   ${ticket.effort}`, MARGIN + 12, cursor.y + 32, 7, cursor.fonts.regular, MUTED, 300);
      wrapText(cursor, ticket.whatToDo[0] || ticket.businessImpact, MARGIN + 12, cursor.y + 44, PAGE_W - MARGIN * 2 - 24, 7, cursor.fonts.regular, DIM, 9, 1);
      cursor.y += 58;
    }
  }

  if (scan.signals?.robots.rawPreview) {
    section(cursor, "ROBOTS.TXT SNIPPET");
    wrapMono(cursor, scan.signals.robots.rawPreview.slice(0, 700));
  }
}

function identityCards(scan: ScanRecord) {
  const probes = scan.reliability?.probes ?? scan.signals?.reliability?.probes ?? [];
  if (probes.length) {
    const cards = probes.map((probe) => ({
      name: probe.name,
      policy: probe.declaredPolicy,
      parity: probe.similarityPct == null ? "n/a" : `${probe.similarityPct}% parity`,
      parityPct: probe.similarityPct ?? 0,
      verdict: probe.verdict,
      label: verdictLabel(probe.verdict),
    }));
    const apple = scan.agents.find((agent) => /apple/i.test(agent.name) || agent.id === "applebot");
    if (apple && !cards.some((card) => /apple/i.test(card.name))) {
      cards.push({
        name: apple.name,
        policy: apple.declaredPolicy || (apple.status === "Blocked" ? "Blocked" : "Allowed"),
        parity: apple.status,
        parityPct: apple.status === "Works" ? 100 : apple.status === "Partial" ? 55 : 8,
        verdict: apple.status === "Blocked" ? "hard_blocked" : apple.status === "Works" ? "identical" : "degraded_partial",
        label: apple.status === "Blocked" ? "BLOCKED" : apple.status === "Works" ? "ALLOWED" : "FRICTION",
      });
    }
    return cards;
  }
  return buildAssistantGlance(scan).map((card) => ({
    name: card.name,
    policy: card.status,
    parity: card.status === "Can browse" ? "Allowed" : card.status,
    parityPct: card.status === "Can browse" ? 100 : card.status === "Friction" ? 55 : 8,
    verdict: card.status === "Blocked" ? "hard_blocked" : card.status === "Can browse" ? "identical" : "degraded_partial",
    label: card.status === "Blocked" ? "BLOCKED" : card.status === "Can browse" ? "ALLOWED" : "FRICTION",
  }));
}

function addPage(doc: PDFDocument): PDFPage {
  const page = doc.addPage([PAGE_W, PAGE_H]);
  page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: BG });
  drawAccentBar(page);
  return page;
}

function drawAccentBar(page: PDFPage) {
  const stops = [CYAN, VIOLET, EMERALD];
  const slices = 90;
  for (let i = 0; i < slices; i += 1) {
    const t = i / (slices - 1);
    const color = t < 0.5 ? mix(stops[0], stops[1], t / 0.5) : mix(stops[1], stops[2], (t - 0.5) / 0.5);
    page.drawRectangle({
      x: (PAGE_W * i) / slices,
      y: PAGE_H - 4.5,
      width: PAGE_W / slices + 0.4,
      height: 4.5,
      color,
    });
  }
}

function newPage(cursor: Cursor) {
  cursor.page = addPage(cursor.doc);
  drawHeader(cursor);
}

function drawHeader(cursor: Cursor) {
  if (cursor.logo) {
    const h = 20;
    const w = (cursor.logo.width / cursor.logo.height) * h;
    cursor.page.drawImage(cursor.logo, { x: MARGIN, y: PAGE_H - 40, width: w, height: h });
    text(cursor, cursor.headerLabel, MARGIN + w + 12, 30, 7.5, cursor.fonts.semibold, CYAN, 250);
  } else {
    text(cursor, "McCann Digital", MARGIN, 30, 10, cursor.fonts.semibold, TEXT, 120);
    text(cursor, cursor.headerLabel, MARGIN + 118, 30, 7.5, cursor.fonts.semibold, CYAN, 230);
  }
  text(cursor, cursor.date, PAGE_W - MARGIN - 168, 30, 7.5, cursor.fonts.mono, MUTED, 62);
  drawPill(cursor, cursor.domain, PAGE_W - MARGIN, 18, CYAN, true);
  cursor.page.drawRectangle({
    x: MARGIN,
    y: PAGE_H - 48,
    width: PAGE_W - MARGIN * 2,
    height: 0.6,
    color: LINE,
  });
  cursor.y = 60;
}

function stampFooters(doc: PDFDocument, fonts: Fonts, domain: string) {
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: FOOTER_H, color: BG_FOOTER });
    page.drawRectangle({ x: 0, y: FOOTER_H, width: PAGE_W, height: 0.6, color: LINE });
    const label = filterFont(
      `McCann Digital   ·   AgentX AI Readiness Audit   ·   ${domain}   ·   Page ${index + 1} / ${pages.length}`,
      fonts.regular,
      fonts.charset.regular,
    );
    page.drawText(label, {
      x: MARGIN,
      y: 12,
      size: 7.5,
      font: fonts.regular,
      color: MUTED,
    });
  });
}

function drawGauge(cursor: Cursor, cx: number, cyTop: number, score: number, tier: string, color: RGB) {
  const cy = PAGE_H - cyTop;
  const radius = 48;
  cursor.page.drawCircle({
    x: cx,
    y: cy,
    size: radius + 8,
    color: CARD_ALT,
    borderColor: LINE,
    borderWidth: 0.6,
    opacity: 0.9,
  });
  drawArc(cursor.page, cx, cy, radius, 1, LINE, 6);
  drawArc(cursor.page, cx, cy, radius, score / 100, color, 6.5);
  const scoreText = String(score);
  const scoreW = cursor.fonts.bold.widthOfTextAtSize(scoreText, 22);
  cursor.page.drawText(scoreText, {
    x: cx - scoreW / 2,
    y: cy - 2,
    size: 22,
    font: cursor.fonts.bold,
    color: TEXT,
  });
  const out = "/ 100";
  const outW = cursor.fonts.regular.widthOfTextAtSize(out, 8);
  cursor.page.drawText(out, {
    x: cx - outW / 2,
    y: cy - 16,
    size: 8,
    font: cursor.fonts.regular,
    color: MUTED,
  });
  const tierW = cursor.fonts.semibold.widthOfTextAtSize(tier, 7);
  roundRect(cursor.page, cx - tierW / 2 - 8, cyTop + 58, tierW + 16, 14, 7, CARD_ALT, color);
  cursor.page.drawText(tier, {
    x: cx - tierW / 2,
    y: cy - 68,
    size: 7,
    font: cursor.fonts.semibold,
    color,
  });
}

function drawArc(page: PDFPage, cx: number, cy: number, radius: number, portion: number, color: RGB, thickness: number) {
  const start = (225 * Math.PI) / 180;
  const sweep = ((270 * Math.PI) / 180) * Math.max(0, Math.min(1, portion));
  const steps = Math.max(10, Math.round(72 * Math.max(portion, 0.15)));
  for (let i = 0; i < steps; i += 1) {
    const a0 = start - (sweep * i) / steps;
    const a1 = start - (sweep * (i + 1)) / steps;
    page.drawLine({
      start: { x: cx + Math.cos(a0) * radius, y: cy + Math.sin(a0) * radius },
      end: { x: cx + Math.cos(a1) * radius, y: cy + Math.sin(a1) * radius },
      thickness,
      color,
    });
  }
}

function section(cursor: Cursor, title: string) {
  ensure(cursor, 30);
  cursor.y += 6;
  text(cursor, title, MARGIN, cursor.y, 8, cursor.fonts.semibold, CYAN, 500);
  cursor.y += 14;
}

function emptyCard(cursor: Cursor, value: string) {
  ensure(cursor, 32);
  roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 28, 8, CARD, LINE);
  text(cursor, value, MARGIN + 12, cursor.y + 18, 8, cursor.fonts.regular, MUTED, PAGE_W - MARGIN * 2 - 24);
  cursor.y += 34;
}

function matrixHeader(cursor: Cursor) {
  ensure(cursor, 16);
  text(cursor, "IDENTITY", MARGIN + 10, cursor.y, 6.5, cursor.fonts.semibold, DIM, 120);
  text(cursor, "POLICY", MARGIN + 148, cursor.y, 6.5, cursor.fonts.semibold, DIM, 70);
  text(cursor, "EDGE", MARGIN + 230, cursor.y, 6.5, cursor.fonts.semibold, DIM, 50);
  text(cursor, "PARITY", MARGIN + 300, cursor.y, 6.5, cursor.fonts.semibold, DIM, 40);
  text(cursor, "VERDICT", PAGE_W - MARGIN - 70, cursor.y, 6.5, cursor.fonts.semibold, DIM, 60);
  cursor.y += 12;
}

function discoveryRow(cursor: Cursor, target: string, status: string, detail: string, color: RGB) {
  ensure(cursor, 30);
  roundRect(cursor.page, MARGIN, cursor.y, PAGE_W - MARGIN * 2, 26, 8, CARD, LINE);
  text(cursor, target, MARGIN + 10, cursor.y + 16, 7, cursor.fonts.mono, TEXT, 300);
  text(cursor, detail, MARGIN + 318, cursor.y + 16, 7, cursor.fonts.regular, MUTED, 110);
  drawPill(cursor, status, PAGE_W - MARGIN - 10, cursor.y + 6, color, true);
  cursor.y += 30;
}

function wrapMono(cursor: Cursor, value: string) {
  const rawLines = sanitizePdfText(value, 900).split(/\r?\n/);
  const lines = rawLines.flatMap((line) => wrap(cursor, line || " ", cursor.fonts.mono, 7, PAGE_W - MARGIN * 2 - 20, 240));
  for (const item of lines.slice(0, 18)) {
    ensure(cursor, 12);
    text(cursor, item, MARGIN + 4, cursor.y, 7, cursor.fonts.mono, MUTED, PAGE_W - MARGIN * 2);
    cursor.y += 11;
  }
  cursor.y += 4;
}

function ensure(cursor: Cursor, needed: number) {
  if (cursor.y + needed <= CONTENT_BOTTOM) return;
  newPage(cursor);
}

function drawPill(cursor: Cursor, label: string, x: number, yTop: number, color: RGB, alignRight: boolean) {
  const value = fit(cursor, label, cursor.fonts.semibold, 6.5, 124);
  const w = Math.min(136, cursor.fonts.semibold.widthOfTextAtSize(filterFor(cursor, value, cursor.fonts.semibold), 6.5) + 14);
  const left = alignRight ? x - w : x;
  roundRect(cursor.page, left, yTop, w, 13, 6.5, CARD_ALT, color);
  cursor.page.drawText(filterFor(cursor, value, cursor.fonts.semibold), {
    x: left + 7,
    y: PAGE_H - yTop - 9.4,
    size: 6.5,
    font: cursor.fonts.semibold,
    color,
  });
}

function drawStatusCode(cursor: Cursor, status: number, x: number, yTop: number) {
  const label = status > 0 ? `${status}` : "ERR";
  const color = status >= 200 && status < 300 ? EMERALD : status === 429 ? AMBER : status >= 400 || status === 0 ? ROSE : CYAN;
  drawPill(cursor, status >= 200 && status < 300 ? `${status} OK` : label, x, yTop, color, false);
}

function text(
  cursor: Cursor,
  value: string,
  x: number,
  yTop: number,
  size: number,
  font: PDFFont,
  color: RGB,
  maxWidth: number,
) {
  const clipped = fit(cursor, value, font, size, maxWidth);
  drawRuns(cursor, clipped, x, PAGE_H - yTop, size, font, color);
}

function drawLabel(
  cursor: Cursor,
  value: string,
  x: number,
  yTop: number,
  size: number,
  font: PDFFont,
  color: RGB,
  maxWidth: number,
) {
  const clipped = fit(cursor, value, font, size, maxWidth);
  const hebrewOnly = /[\u0590-\u05FF]/.test(clipped) && !/[A-Za-z]/.test(clipped);
  const width = measure(cursor, clipped, font, size);
  const left = hebrewOnly ? x + Math.max(0, maxWidth - width) : x;
  drawRuns(cursor, clipped, left, PAGE_H - yTop, size, font, color);
}

function wrapText(
  cursor: Cursor,
  value: string,
  x: number,
  yTop: number,
  maxWidth: number,
  size: number,
  font: PDFFont,
  color: RGB,
  lineHeight: number,
  maxLines: number,
) {
  const lines = wrap(cursor, value, font, size, maxWidth, 500);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines && shown.length) {
    shown[shown.length - 1] = fit(cursor, `${shown[shown.length - 1]}...`, font, size, maxWidth);
  }
  shown.forEach((item, index) => {
    drawRuns(cursor, item, x, PAGE_H - (yTop + index * lineHeight), size, font, color);
  });
}

function wrap(cursor: Cursor, value: string, font: PDFFont, size: number, maxWidth: number, maxChars: number): string[] {
  const words = safe(value, maxChars).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const pieces = breakLong(cursor, word, font, size, maxWidth);
    for (const piece of pieces) {
      const next = current ? `${current} ${piece}` : piece;
      if (measure(cursor, next, font, size) <= maxWidth) current = next;
      else {
        if (current) lines.push(current);
        current = piece;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function breakLong(cursor: Cursor, word: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (measure(cursor, word, font, size) <= maxWidth) return [word];
  const parts: string[] = [];
  let current = "";
  for (const char of word) {
    const next = current + char;
    if (current && measure(cursor, next, font, size) > maxWidth) {
      parts.push(current);
      current = char;
    } else current = next;
  }
  if (current) parts.push(current);
  return parts;
}

function fit(cursor: Cursor, value: string, font: PDFFont, size: number, maxWidth: number): string {
  let out = safe(value, 240);
  const chars = [...out];
  while (chars.length > 1 && measure(cursor, chars.join(""), font, size) > maxWidth) {
    chars.pop();
    out = `${chars.join("")}...`;
  }
  return chars.length ? (out.endsWith("...") ? out : chars.join("")) : "";
}

function measure(cursor: Cursor, value: string, font: PDFFont, size: number): number {
  return splitRuns(value).reduce((sum, run) => {
    const active = run.hebrew ? cursor.fonts.hebrew : font;
    return sum + active.widthOfTextAtSize(filterFor(cursor, run.text, active), size);
  }, 0);
}

function drawRuns(cursor: Cursor, value: string, x: number, baseline: number, size: number, font: PDFFont, color: RGB) {
  let cursorX = x;
  for (const run of splitRuns(value)) {
    const active = run.hebrew ? cursor.fonts.hebrew : font;
    const raw = run.hebrew ? [...run.text].reverse().join("") : run.text;
    const textValue = filterFor(cursor, raw, active);
    if (!textValue) continue;
    cursor.page.drawText(textValue, { x: cursorX, y: baseline, size, font: active, color });
    cursorX += active.widthOfTextAtSize(textValue, size);
  }
}

function safe(value: string, max: number): string {
  return sanitizePdfText(value ?? "", max)
    .replace(/[\u0009\u000A\u000D]/g, " ")
    .replace(/[→⟶]/g, "->")
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

function filterFor(cursor: Cursor, value: string, font: PDFFont): string {
  const charset =
    font === cursor.fonts.hebrew
      ? cursor.fonts.charset.hebrew
      : font === cursor.fonts.mono
        ? cursor.fonts.charset.mono
        : font === cursor.fonts.bold
          ? cursor.fonts.charset.bold
          : font === cursor.fonts.semibold
            ? cursor.fonts.charset.semibold
            : cursor.fonts.charset.regular;
  return filterFont(value, font, charset);
}

function filterFont(value: string, font: PDFFont, charset: Set<number>): string {
  void font;
  return [...value].map((char) => (char === " " || charset.has(char.codePointAt(0) ?? 0) ? char : "")).join("");
}

function splitRuns(value: string): Array<{ text: string; hebrew: boolean }> {
  const runs: Array<{ text: string; hebrew: boolean }> = [];
  for (const char of value) {
    const hebrew = /[\u0590-\u05FF]/.test(char);
    const last = runs[runs.length - 1];
    if (last && last.hebrew === hebrew) last.text += char;
    else runs.push({ text: char, hebrew });
  }
  return runs;
}

function roundRect(page: PDFPage, x: number, yTop: number, w: number, h: number, r: number, fill: RGB, border: RGB) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  const path = `M ${radius} 0 H ${w - radius} Q ${w} 0 ${w} ${radius} V ${h - radius} Q ${w} ${h} ${w - radius} ${h} H ${radius} Q 0 ${h} 0 ${h - radius} V ${radius} Q 0 0 ${radius} 0 Z`;
  page.drawSvgPath(path, {
    x,
    y: PAGE_H - yTop,
    color: fill,
    borderColor: border,
    borderWidth: 0.8,
  });
}

function statusColor(status: AuditPillarStatus): RGB {
  if (status === "Verified") return EMERALD;
  if (status === "Blocked") return ROSE;
  if (status === "Optional") return MUTED;
  return AMBER;
}

function verdictColor(verdict: string): RGB {
  if (verdict === "identical" || verdict === "markdown_native") return EMERALD;
  if (verdict === "hard_blocked" || verdict === "soft_blocked") return ROSE;
  return AMBER;
}

function verdictLabel(verdict: string): string {
  if (verdict === "identical") return "IDENTICAL";
  if (verdict === "markdown_native") return "MARKDOWN";
  if (verdict === "soft_blocked") return "SOFT BLOCK";
  if (verdict === "degraded_partial") return "DEGRADED";
  if (verdict === "hard_blocked") return "BLOCKED";
  return verdict.replaceAll("_", " ").toUpperCase();
}

function repeatColor(verdict: string): RGB {
  if (verdict === "consistent") return EMERALD;
  if (verdict === "rate_limited_second_hit") return ROSE;
  return AMBER;
}

function ledgerColor(status: string): RGB {
  const value = status.toLowerCase();
  if (/(ok|verified|identical|present|served|allowed|consistent|200)/.test(value)) return EMERALD;
  if (/(block|mismatch|fail|403|429|error|rate_limited)/.test(value)) return ROSE;
  if (/(optional|missing|none|fallback|not found)/.test(value)) return MUTED;
  return AMBER;
}

function ledgerLabel(status: string): string {
  return status.replaceAll("_", " ").toUpperCase();
}

function repeatLabel(verdict: string): string {
  if (verdict === "consistent") return "CONSISTENT";
  if (verdict === "cookie_gated") return "COOKIE GATED";
  if (verdict === "rate_limited_second_hit") return "RATE LIMITED";
  if (verdict === "inconsistent_drift") return "DRIFT";
  return verdict.replaceAll("_", " ").toUpperCase();
}

function executiveActionSummary(impact: string): string {
  return impact === "High impact"
    ? "Prioritize this fix so assistants can complete the customer journey."
    : "Ship this small change to reduce friction for AI assistants.";
}

function handoffLine(ticket: string): string {
  const line = ticket
    .split(/\n+/)
    .map((item) => item.replace(/^#+\s*/, "").replace(/^\*\*|\*\*$/g, "").trim())
    .find((item) => item && !/^title:/i.test(item));
  return line || ticket;
}

async function embedImage(doc: PDFDocument, dataUrl?: string | null) {
  if (!dataUrl?.startsWith("data:image/")) return null;
  try {
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;
    const bytes = decodeBase64(base64);
    if (dataUrl.startsWith("data:image/png")) return await doc.embedPng(bytes);
    if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) return await doc.embedJpg(bytes);
    return await doc.embedPng(bytes);
  } catch {
    return null;
  }
}

function decodeBase64(value: string): Uint8Array {
  if (typeof atob === "function") {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  return Uint8Array.from(Buffer.from(value, "base64"));
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return rgb(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t);
}

function hex(value: string): RGB {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
