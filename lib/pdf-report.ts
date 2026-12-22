import { jsPDF } from "jspdf";
import { buildAgentMatrix, hostnameOf } from "@/lib/audit-report";
import {
  buildCapabilityCards,
  buildExecutiveVerdict,
  buildItTickets,
  buildSafeToIgnore,
  buildSpotlightActions,
  journeyExecutiveSummary,
} from "@/lib/executive-report";
import { resolveAuditDepth } from "@/lib/audit-depth";
import { sanitizePdfText } from "@/lib/http-security";
import type { ScanRecord } from "@/lib/types";

export type PdfBrandAssets = {
  logoDataUrl?: string | null;
  campfireDataUrl?: string | null;
};

const CYAN: [number, number, number] = [41, 212, 232];
const ORANGE: [number, number, number] = [245, 130, 32];
const INK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [71, 85, 105];
const WHITE: [number, number, number] = [247, 251, 255];

export function pdfFileName(url: string, createdAt: string): string {
  const host = hostnameOf(url).replace(/[^a-z0-9.-]+/gi, "-") || "site";
  const day = createdAt.slice(0, 10) || new Date().toISOString().slice(0, 10);
  return `agentx-audit-${host}-${day}.pdf`;
}

export function buildAuditPdf(scan: ScanRecord, assets: PdfBrandAssets = {}): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  const verdict = buildExecutiveVerdict(scan);
  const capabilities = buildCapabilityCards(scan);
  const actions = buildSpotlightActions(scan);
  const tickets = buildItTickets(scan);
  const auditDepth = resolveAuditDepth(scan);
  let y = 0;

  const paintCover = () => {
    doc.setFillColor(0, 0, 0);
    doc.rect(0, 0, pageWidth, 168, "F");
    doc.setFillColor(...CYAN);
    doc.rect(0, 168, pageWidth, 5, "F");
    if (assets.logoDataUrl) {
      try {
        doc.addImage(assets.logoDataUrl, "PNG", margin, 18, 124, 30);
      } catch {
        // Optional logo.
      }
    }
    if (assets.campfireDataUrl) {
      try {
        doc.addImage(assets.campfireDataUrl, "PNG", pageWidth - margin - 56, 16, 56, 44);
      } catch {
        // Optional art.
      }
    }
    doc.setTextColor(...ORANGE);
    doc.setFontSize(9);
    doc.text("McCann Digital  ·  The Agent & The Caveman", margin, 64);
    doc.setTextColor(...WHITE);
    doc.setFontSize(20);
    doc.text("Executive Agent Readiness Audit", margin, 90);
    doc.setFontSize(12);
    doc.text(hostnameOf(scan.url), margin, 110);
    doc.setTextColor(183, 194, 212);
    doc.setFontSize(9);
    doc.text(`Score ${scan.overallScore}/100   ·   ${scan.createdAt.slice(0, 10)}`, margin, 128);
    y = 192;
  };

  const paintHeader = () => {
    doc.setFillColor(0, 0, 0);
    doc.rect(0, 0, pageWidth, 48, "F");
    doc.setFillColor(...CYAN);
    doc.rect(0, 48, pageWidth, 3, "F");
    doc.setTextColor(...WHITE);
    doc.setFontSize(11);
    doc.text("AgentX Executive Audit", margin, 28);
    y = 68;
  };

  const ensure = (needed: number) => {
    if (y + needed < pageHeight - 46) return;
    doc.addPage();
    paintHeader();
  };

  const write = (text: string, size = 10, color: [number, number, number] = INK, gap = 6) => {
    const lineHeight = Math.ceil(size * 1.35);
    const lines = doc.splitTextToSize(sanitizePdfText(text, 1200), contentWidth) as string[];
    for (const line of lines) {
      ensure(lineHeight + 2);
      doc.setFontSize(size);
      doc.setTextColor(...color);
      doc.text(line, margin, y);
      y += lineHeight;
    }
    y += gap;
  };

  const heading = (title: string) => {
    ensure(26);
    doc.setTextColor(...INK);
    doc.setFontSize(13);
    doc.text(sanitizePdfText(title, 120), margin, y);
    y += 16;
  };

  paintCover();
  heading("The verdict");
  write(verdict, 12, INK, 10);

  heading("Can AI use this site?");
  capabilities.forEach((card) => write(`${card.label}: ${card.status} · ${card.takeaway}`, 11, INK, 4));
  y += 6;
  if (auditDepth) {
    heading("Audit depth");
    write(
      `${auditDepth.strip.liveChecks} live checks  ·  ${auditDepth.strip.identitiesSimulated} identities  ·  ${auditDepth.strip.repeatVisits} repeat visits  ·  ${auditDepth.strip.internalPagesWalked} internal pages  ·  ${auditDepth.strip.dnsSslNodesVerified} secure-connection nodes  ·  ${auditDepth.strip.scanDurationMs} ms`,
      10,
      INK,
      6,
    );
    heading("What we tested and what we found");
    for (const pillar of auditDepth.pillars) {
      write(`${pillar.label}  ·  ${pillar.status}`, 10, INK, 2);
      write(`Tested: ${pillar.tested}`, 9, MUTED, 1);
      write(`Found: ${pillar.found}`, 9, INK, 4);
    }
  }
  if (scan.reliability?.executiveSummary) {
    heading("Test Reliability & Consistency");
    write(scan.reliability.executiveSummary, 11, INK, 4);
    if (scan.reliability.markdownOrMcpDetected) write("AI-ready Markdown / MCP detected", 10, MUTED, 8);
  }

  heading("What to do next");
  actions.forEach((action, index) => write(`${index + 1}. ${action.title}  ·  ${action.impact}`, 10, INK, 3));
  y += 4;
  write(buildSafeToIgnore(scan), 10, MUTED, 10);

  heading("Live journey");
  write(journeyExecutiveSummary(scan.journey), 10, MUTED, 10);

  doc.addPage();
  paintHeader();
  heading("Prioritized IT action plan");
  for (const ticket of tickets.slice(0, 10)) {
    write(`${ticket.bucket}  ·  ${ticket.owner}  ·  ${ticket.effort}`, 9, ORANGE, 2);
    write(ticket.title, 11, INK, 3);
    write(`Business impact: ${ticket.businessImpact}`, 9, MUTED, 3);
    ticket.whatToDo.forEach((step, index) => write(`${index + 1}. ${step}`, 9, INK, 2));
    y += 4;
  }

  heading("Technical evidence appendix");
  if (auditDepth) {
    write("Audit depth and evidence ledger", 10, INK, 4);
    for (const row of auditDepth.ledger) {
      write(`${row.layer}  ·  ${row.target}  ·  ${row.count}  ·  ${row.status}  ·  ${row.finding}`, 8, MUTED, 2);
    }
  }
  if (scan.diagnostics?.tlsPool) {
    write(
      scan.diagnostics.tlsPool.diagnosis?.impactSummary ||
        scan.diagnostics.healthySummary ||
        `TLS pool ${scan.diagnostics.tlsPool.healthyIps}/${scan.diagnostics.tlsPool.totalIps} healthy.`,
      9,
      INK,
      6,
    );
    for (const row of scan.diagnostics.tlsPool.results) {
      write(`${row.ip}  ·  ${row.status}  ·  ${row.subjectCN || "n/a"}  ·  ${row.errorDetail || "Certificate matches host"}`, 8, MUTED, 2);
    }
  }
  for (const row of buildAgentMatrix(scan)) {
    write(`${row.name}  ·  ${row.role}  ·  ${row.declaredPolicy}  ·  ${row.observedProbe}  ·  ${row.nature}`, 8, MUTED, 2);
  }
  if (scan.reliability) {
    write("Differential probe matrix", 10, INK, 4);
    for (const probe of [...scan.reliability.probes, scan.reliability.markdownProbe].filter(Boolean)) {
      write(
        `${probe!.name}  ·  ${probe!.declaredPolicy}  ·  HTTP ${probe!.fingerprint.status}  ·  ${probe!.similarityPct ?? "n/a"}% parity  ·  ${probe!.verdict}`,
        8,
        MUTED,
        2,
      );
    }
    write("Visit #1 vs. Visit #2 consistency", 10, INK, 4);
    for (const repeat of scan.reliability.repeats) {
      write(
        `${repeat.identity}  ·  ${repeat.visit1.status} → ${repeat.visit2.status}  ·  ${repeat.visit1VsVisit2SimilarityPct}%  ·  cookie ${repeat.visit1.setCookie ? "yes" : "no"}  ·  ${repeat.verdict}`,
        8,
        MUTED,
        2,
      );
    }
    write("MCP and Markdown discovery", 10, INK, 4);
    write(
      `Markdown negotiation: ${scan.reliability.discovery.markdownNegotiation.servedMarkdown ? "served Markdown" : "HTML fallback"} · ${scan.reliability.discovery.markdownNegotiation.contentType || "n/a"}`,
      8,
      MUTED,
      2,
    );
    for (const item of scan.reliability.discovery.markdownAlternates) {
      write(`${item.source}  ·  ${item.href}  ·  ${item.present ? "present" : "not found"}`, 8, MUTED, 2);
    }
    for (const item of scan.reliability.discovery.mcpEndpoints) {
      write(`${item.via}  ·  ${item.url}  ·  ${item.present ? "present" : "not found"}`, 8, MUTED, 2);
    }
  }
  if (scan.signals?.robots.rawPreview) {
    write("robots.txt snippet", 10, INK, 4);
    write(scan.signals.robots.rawPreview.slice(0, 700), 8, MUTED, 6);
  }
  if (scan.diagnostics?.tlsPool?.diagnosis?.verificationCommand) {
    write(`Verify: ${scan.diagnostics.tlsPool.diagnosis.verificationCommand}`, 8, MUTED, 6);
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFillColor(0, 0, 0);
    doc.rect(0, pageHeight - 32, pageWidth, 32, "F");
    doc.setTextColor(183, 194, 212);
    doc.setFontSize(8);
    doc.text("Generated by AgentX  ·  Powered by McCann Digital", margin, pageHeight - 14);
    doc.text(`Page ${page} of ${pages}`, pageWidth - margin - 58, pageHeight - 14);
  }

  return new Uint8Array(doc.output("arraybuffer"));
}

export function pdfLooksValid(bytes: Uint8Array): boolean {
  const header = String.fromCharCode(...bytes.slice(0, 5));
  return header === "%PDF-" && bytes.byteLength > 200;
}
