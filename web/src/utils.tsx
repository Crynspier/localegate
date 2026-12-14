import React from "react";
import type {
  FieldDiagnostic,
  GateDecisionStatus,
  RateMetric,
} from "./contracts";

export async function extractErrorMessage(resp: Response): Promise<string> {
  const fallback = `HTTP ${resp.status}`;
  let rawText = "";
  try {
    rawText = await resp.text();
  } catch {
    return fallback;
  }
  if (!rawText) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(rawText) as { detail?: unknown };
    const detail = parsed?.detail;
    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail)) {
      const parts = detail.map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const obj = item as { loc?: unknown; msg?: unknown };
          const loc = Array.isArray(obj.loc) ? obj.loc.join(".") : "";
          const msg =
            typeof obj.msg === "string" ? obj.msg : JSON.stringify(obj);
          return loc ? `${loc}: ${msg}` : msg;
        }
        return String(item);
      });
      return parts.join("; ") || fallback;
    }
    if (detail && typeof detail === "object") {
      return JSON.stringify(detail);
    }
  } catch {
    return rawText.slice(0, 300);
  }
  return fallback;
}

export function formatRateMetric(metric?: RateMetric | null): string {
  if (!metric || typeof metric.rate !== "number") {
    return "-";
  }
  const pct = (metric.rate * 100).toFixed(1);
  if (
    typeof metric.numerator === "number" &&
    typeof metric.denominator === "number"
  ) {
    return `${pct}% (${metric.numerator}/${metric.denominator})`;
  }
  return `${pct}%`;
}

export function formatSignedPp(diff?: number | null): string {
  if (typeof diff !== "number" || Number.isNaN(diff)) {
    return "-";
  }
  const pp = diff * 100;
  const sign = pp > 0 ? "+" : "";
  return `${sign}${pp.toFixed(1)} pp`;
}

export function formatCanonicalValue(val: unknown): string {
  if (val === null || val === undefined) {
    return "-";
  }
  if (typeof val === "string") {
    return val;
  }
  if (typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  return JSON.stringify(val);
}

export function getDecisionPostureLabel(status: GateDecisionStatus): string {
  switch (status) {
    case "EXECUTED":
      return "COMMITTED_SIMULATED";
    case "AWAITING_CONFIRMATION":
      return "HOLD_REQUIRE_CONFIRM";
    case "NEEDS_CLARIFICATION":
      return "FAIL_CLOSED_CLARIFY";
    case "BLOCKED":
      return "FAIL_CLOSED_BLOCK";
    case "NO_ACTION":
      return "NO_TOOL_DISPATCH";
    case "MODEL_ERROR":
      return "FAIL_CLOSED_MODEL_ERR";
  }
}

export function parseJsonl<T>(rawText: string): T[] {
  const out: T[] = [];
  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as T);
    } catch {
      // Skip malformed line defensively
    }
  }
  return out;
}

export function renderHighlightedText(
  text: string,
  diagnostics: FieldDiagnostic[]
): React.ReactNode {
  if (!text) {
    return (
      <span style={{ color: "var(--text-muted)" }}>
        (Source text not cached in this browser session.)
      </span>
    );
  }
  const codePoints = Array.from(text);
  const validSpans = diagnostics
    .filter(
      (
        d
      ): d is FieldDiagnostic & { start_offset: number; end_offset: number } =>
        typeof d.start_offset === "number" &&
        typeof d.end_offset === "number" &&
        d.start_offset >= 0 &&
        d.end_offset <= codePoints.length &&
        d.start_offset < d.end_offset
    )
    .sort(
      (a, b) => a.start_offset - b.start_offset || b.end_offset - a.end_offset
    );

  if (validSpans.length === 0) {
    return <span>{text}</span>;
  }

  // Merge whitelisted overlapping spans (e.g. amount + currency sharing "1.234,56 €")
  interface MergedSpan {
    start: number;
    end: number;
    fields: string[];
    u16Start?: number | null;
    u16End?: number | null;
  }
  const merged: MergedSpan[] = [];
  for (const span of validSpans) {
    const prev = merged[merged.length - 1];
    if (prev && span.start_offset < prev.end) {
      prev.end = Math.max(prev.end, span.end_offset);
      if (!prev.fields.includes(span.field_name)) {
        prev.fields.push(span.field_name);
      }
      if (
        typeof span.utf16_end_offset === "number" &&
        typeof prev.u16End === "number"
      ) {
        prev.u16End = Math.max(prev.u16End, span.utf16_end_offset);
      }
    } else {
      merged.push({
        start: span.start_offset,
        end: span.end_offset,
        fields: [span.field_name],
        u16Start: span.utf16_start_offset,
        u16End: span.utf16_end_offset,
      });
    }
  }

  const segments: React.ReactNode[] = [];
  let cursor = 0;
  merged.forEach((span, idx) => {
    if (span.start > cursor) {
      segments.push(
        <span key={`plain-${idx}`}>
          {codePoints.slice(cursor, span.start).join("")}
        </span>
      );
    }
    const matchedText = codePoints.slice(span.start, span.end).join("");
    const fieldLabel = span.fields.join(", ");
    const u16Suffix =
      typeof span.u16Start === "number" && typeof span.u16End === "number"
        ? ` | UTF-16 [${span.u16Start}:${span.u16End}]`
        : "";
    segments.push(
      <mark
        key={`mark-${idx}`}
        className="evidence-highlight"
        title={`${fieldLabel} CP [${span.start}:${span.end}]${u16Suffix}`}
      >
        {matchedText} ({fieldLabel})
      </mark>
    );
    cursor = span.end;
  });

  if (cursor < codePoints.length) {
    segments.push(
      <span key="plain-tail">{codePoints.slice(cursor).join("")}</span>
    );
  }
  return <>{segments}</>;
}
