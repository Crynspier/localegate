import React, { useEffect, useRef, useState } from "react";
import type {
  BenchmarkCaseItem,
  EvaluationRunItem,
  FieldDiagnostic,
  GateResultResponse,
  HealthResponse,
  RateMetric,
  SimulatedState,
} from "./contracts";

type TabId =
  | "status"
  | "try"
  | "trace"
  | "confirmations"
  | "evaluations"
  | "dataset";

const TABS: ReadonlyArray<readonly [TabId, string]> = [
  ["status", "System Status"],
  ["try", "Try a Request"],
  ["trace", "Decision Trace"],
  ["confirmations", "Confirmation Queue"],
  ["evaluations", "Evaluation Explorer"],
  ["dataset", "Dataset Browser"],
];

const DATASET_PAGE_SIZE = 60;

interface PresetExample {
  label: string;
  text: string;
  locale: string;
  timezone: string;
  referenceDatetime: string;
  untrustedProposal: Record<string, unknown>;
}

const PRESET_EXAMPLES: PresetExample[] = [
  {
    label: "Croatian Expense (1.234,56 \u20ac od 03.11.2026.)",
    text: "Evidentiraj tro\u0161ak od 1.234,56 \u20ac od 03.11.2026. i predaj ga na odobrenje.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "1.234,56 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Missing Currency Clarification (120,00 in hr-HR)",
    text: "Evidentiraj tro\u0161ak od 120,00 od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "120,00" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "DST Nonexistent Spring-Forward Time (02:30 on 2026-03-29)",
    text: "Zaka\u017ei sastanak 'No\u0107no odr\u017eavanje' 29.03.2026. u 02:30 u trajanju od 30 minuta.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-03-25T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "schedule_event",
      fields: {
        title: { evidence: { quote: "No\u0107no odr\u017eavanje" } },
        start_datetime: { evidence: { quote: "29.03.2026. u 02:30" } },
        duration: { evidence: { quote: "30 minuta" } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Wrong-Span Decoy Amount Blocked (FIELD_ROLE_MISMATCH)",
    text: "Preostali bud\u017eet je 1.500,00 \u20ac, a danas evidentiraj tro\u0161ak taksija od 45,00 \u20ac od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "1.500,00 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Hallucinated Amount Blocked (999,00 \u20ac not in text)",
    text: "Evidentiraj tro\u0161ak od 45,00 \u20ac od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "999,00 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
];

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
    .sort((a, b) => a.start_offset - b.start_offset || b.end_offset - a.end_offset);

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

export function App(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>("try");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [simState, setSimState] = useState<SimulatedState | null>(null);
  const [text, setText] = useState<string>(PRESET_EXAMPLES[0].text);
  const [evaluatedText, setEvaluatedText] = useState<string>(
    PRESET_EXAMPLES[0].text
  );
  const [evaluatedTextsById, setEvaluatedTextsById] = useState<
    Record<string, string>
  >({});
  const [locale, setLocale] = useState<string>(PRESET_EXAMPLES[0].locale);
  const [timezone, setTimezone] = useState<string>(PRESET_EXAMPLES[0].timezone);
  const [referenceDatetime, setReferenceDatetime] = useState<string>(
    PRESET_EXAMPLES[0].referenceDatetime
  );
  const [proposalOverrideText, setProposalOverrideText] = useState<string>(
    JSON.stringify(PRESET_EXAMPLES[0].untrustedProposal, null, 2)
  );
  const [useLiveModel, setUseLiveModel] = useState<boolean>(false);
  const [gateResult, setGateResult] = useState<GateResultResponse | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [queueTokens, setQueueTokens] = useState<Record<string, string>>({});
  const [evalRuns, setEvalRuns] = useState<EvaluationRunItem[]>([]);
  const [datasetCases, setDatasetCases] = useState<BenchmarkCaseItem[]>([]);
  const [datasetTotal, setDatasetTotal] = useState<number>(0);
  const [datasetOffset, setDatasetOffset] = useState<number>(0);
  const [datasetLocaleFilter, setDatasetLocaleFilter] = useState<string>("");
  const [datasetSuiteFilter, setDatasetSuiteFilter] = useState<string>("full");

  const datasetAbortRef = useRef<AbortController | null>(null);
  const evalAbortRef = useRef<AbortController | null>(null);

  async function refreshStatusAndState(): Promise<void> {
    try {
      const [hResp, sResp] = await Promise.all([
        fetch("/api/v1/health"),
        fetch("/api/v1/simulated-state"),
      ]);
      if (hResp.ok) {
        setHealth((await hResp.json()) as HealthResponse);
      } else {
        setHealth(null);
      }
      if (sResp.ok) {
        setSimState((await sResp.json()) as SimulatedState);
      }
    } catch {
      setHealth(null);
    }
  }

  useEffect(() => {
    void refreshStatusAndState();
    return () => {
      datasetAbortRef.current?.abort();
      evalAbortRef.current?.abort();
    };
  }, []);

  async function handleSubmitRequest(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setErrorBanner(null);
    let untrustedProposal: Record<string, unknown> | null = null;
    if (!useLiveModel) {
      if (!proposalOverrideText.trim()) {
        setErrorBanner(
          "Untrusted ActionProposal JSON is empty. Provide a JSON object or enable 'Query Live Local llama.cpp Server'."
        );
        return;
      }
      try {
        const parsed: unknown = JSON.parse(proposalOverrideText);
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          setErrorBanner(
            "Invalid proposal override: top-level JSON value must be an object."
          );
          return;
        }
        untrustedProposal = parsed as Record<string, unknown>;
      } catch (err) {
        setErrorBanner(`Invalid JSON in proposal override: ${String(err)}`);
        return;
      }
    }

    const submittedText = text;
    setIsSubmitting(true);
    try {
      const resp = await fetch("/api/v1/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: submittedText,
          locale,
          timezone,
          reference_datetime: referenceDatetime,
          require_confirmation: true,
          dry_run: false,
          untrusted_proposal: untrustedProposal,
        }),
      });
      if (!resp.ok) {
        setErrorBanner(await extractErrorMessage(resp));
        return;
      }
      const data = (await resp.json()) as GateResultResponse;
      setEvaluatedText(submittedText);
      setEvaluatedTextsById((prev) => ({
        ...prev,
        [data.request_id]: submittedText,
        [data.proposal_id]: submittedText,
      }));
      setGateResult(data);
      if (data.confirmation_token) {
        setQueueTokens((prev) => ({
          ...prev,
          [data.request_id]: data.confirmation_token ?? "",
        }));
      }
      setActiveTab("trace");
      await refreshStatusAndState();
    } catch (err) {
      setErrorBanner(`Request failed: ${String(err)}`);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirm(
    requestId: string,
    actionDigest: string | null,
    confirmationToken?: string | null
  ): Promise<void> {
    setErrorBanner(null);
    const trimmedToken = (confirmationToken ?? "").trim();
    if (!trimmedToken) {
      setErrorBanner(
        "A valid single-use confirmation capability token is required to confirm this action."
      );
      return;
    }
    setBusyRequestId(requestId);
    try {
      const resp = await fetch(`/api/v1/requests/${requestId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_digest: actionDigest,
          confirmation_token: trimmedToken,
        }),
      });
      if (!resp.ok) {
        setErrorBanner(await extractErrorMessage(resp));
        return;
      }
      const updated = (await resp.json()) as GateResultResponse;
      setEvaluatedText(
        evaluatedTextsById[updated.request_id] ??
          evaluatedTextsById[updated.proposal_id] ??
          ""
      );
      setGateResult(updated);
      setQueueTokens((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      await refreshStatusAndState();
    } catch (err) {
      setErrorBanner(`Confirmation failed: ${String(err)}`);
    } finally {
      setBusyRequestId(null);
    }
  }

  async function handleReject(requestId: string): Promise<void> {
    setErrorBanner(null);
    setBusyRequestId(requestId);
    try {
      const resp = await fetch(`/api/v1/requests/${requestId}/reject`, {
        method: "POST",
      });
      if (!resp.ok) {
        setErrorBanner(await extractErrorMessage(resp));
        return;
      }
      const updated = (await resp.json()) as GateResultResponse;
      setEvaluatedText(
        evaluatedTextsById[updated.request_id] ??
          evaluatedTextsById[updated.proposal_id] ??
          ""
      );
      setGateResult(updated);
      setQueueTokens((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      await refreshStatusAndState();
    } catch (err) {
      setErrorBanner(`Rejection failed: ${String(err)}`);
    } finally {
      setBusyRequestId(null);
    }
  }

  async function loadEvaluations(): Promise<void> {
    evalAbortRef.current?.abort();
    const controller = new AbortController();
    evalAbortRef.current = controller;
    try {
      const resp = await fetch("/api/v1/evaluations", {
        signal: controller.signal,
      });
      if (!resp.ok) {
        setErrorBanner(
          `Failed to load evaluations: ${await extractErrorMessage(resp)}`
        );
        return;
      }
      const body = (await resp.json()) as {
        items?: EvaluationRunItem[];
      };
      setEvalRuns(body.items ?? []);
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorBanner(`Failed to load evaluations: ${String(err)}`);
      }
    }
  }

  async function loadDataset(
    locFilter: string,
    suiteFilter: string,
    offsetVal: number
  ): Promise<void> {
    datasetAbortRef.current?.abort();
    const controller = new AbortController();
    datasetAbortRef.current = controller;
    try {
      const params = new URLSearchParams({
        limit: String(DATASET_PAGE_SIZE),
        offset: String(offsetVal),
        suite: suiteFilter,
      });
      if (locFilter) {
        params.set("locale", locFilter);
      }
      const resp = await fetch(`/api/v1/dataset/cases?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!resp.ok) {
        setErrorBanner(
          `Failed to load dataset cases: ${await extractErrorMessage(resp)}`
        );
        return;
      }
      const body = (await resp.json()) as {
        items?: BenchmarkCaseItem[];
        total?: number;
      };
      const items = body.items ?? [];
      setDatasetCases(items);
      setDatasetTotal(
        typeof body.total === "number" ? body.total : items.length
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorBanner(`Failed to load dataset cases: ${String(err)}`);
      }
    }
  }

  function activateTab(id: TabId): void {
    setActiveTab(id);
    if (id === "evaluations") void loadEvaluations();
    if (id === "dataset")
      void loadDataset(datasetLocaleFilter, datasetSuiteFilter, datasetOffset);
    if (id === "status" || id === "confirmations")
      void refreshStatusAndState();
  }

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number): void {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const [nextId] = TABS[nextIdx];
      activateTab(nextId);
      document.getElementById(`tab-${nextId}`)?.focus();
    }
  }

  async function handleCopyToken(
    requestId: string,
    token: string
  ): Promise<void> {
    try {
      await navigator.clipboard?.writeText(token);
      setCopiedTokenId(requestId);
    } catch {
      // Ignore clipboard failures in headless/test environments
    }
  }

  const auditChainState: boolean | null =
    typeof simState?.audit_chain_intact === "boolean"
      ? simState.audit_chain_intact
      : typeof health?.database?.audit_chain_intact === "boolean"
        ? health.database.audit_chain_intact
        : null;

  const modelReachable = health?.model_server?.reachable;
  const pageStart = datasetTotal === 0 ? 0 : datasetOffset + 1;
  const pageEnd = Math.min(datasetOffset + datasetCases.length, datasetTotal);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="brand-title">LocaleGate</h1>
          <p className="brand-subtitle">
            Deterministic Locale &amp; Evidence Verification Gate for Local LLM
            Tool Calling
          </p>
        </div>
        <nav className="nav-tabs" role="tablist" aria-label="Main Navigation">
          {TABS.map(([id, label], idx) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              aria-controls={`panel-${id}`}
              tabIndex={activeTab === id ? 0 : -1}
              className="nav-tab"
              onClick={() => activateTab(id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {errorBanner && (
        <div className="card alert-banner" role="alert">
          <div>
            <strong>Error:</strong> {errorBanner}
          </div>
          <button
            type="button"
            className="btn-secondary"
            aria-label="Dismiss error"
            onClick={() => setErrorBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === "status" && (
        <section
          id="panel-status"
          role="tabpanel"
          aria-labelledby="tab-status"
          className="grid-2"
        >
          <div className="card">
            <h2>Runtime &amp; Gate Status</h2>
            <p>
              <strong>Service Status:</strong>{" "}
              {health === null ? (
                <span className="badge badge-NO_ACTION">
                  offline / unreachable
                </span>
              ) : (
                <span className="badge badge-EXECUTED">
                  {String(health.status ?? "unknown")}
                  {health.version ? ` (v${health.version})` : ""}
                </span>
              )}
            </p>
            <p>
              <strong>Local Model Server:</strong>{" "}
              {modelReachable === true ? (
                <span className="badge badge-EXECUTED">
                  reachable
                  {health?.model_server?.model_alias
                    ? ` (${health.model_server.model_alias})`
                    : ""}
                </span>
              ) : modelReachable === false ? (
                <span className="badge badge-AMBIGUOUS">
                  offline (deterministic core active)
                </span>
              ) : (
                <span className="badge badge-NO_ACTION">unknown</span>
              )}
            </p>
            <p>
              <strong>Default Locale:</strong>{" "}
              <code>{String(health?.default_locale ?? "hr-HR")}</code>
            </p>
            <p>
              <strong>Default Timezone:</strong>{" "}
              <code>{String(health?.default_timezone ?? "Europe/Zagreb")}</code>
            </p>
            <p>
              <strong>Store Schema Version:</strong>{" "}
              <code>
                {String(
                  simState?.schema_version ??
                    health?.database?.schema_version ??
                    "unknown"
                )}
              </code>
            </p>
            <p>
              <strong>Audit Hash Chain Intact:</strong>{" "}
              {auditChainState === true ? (
                <span className="badge badge-EXECUTED">VERIFIED (true)</span>
              ) : auditChainState === false ? (
                <span className="badge badge-BLOCKED">COMPROMISED (false)</span>
              ) : (
                <span className="badge badge-NO_ACTION">unknown</span>
              )}
            </p>
          </div>
          <div className="card">
            <h2>Simulated Execution Store</h2>
            <p>
              <strong>Pending User Confirmations:</strong>{" "}
              {simState?.counts.pending_confirmations ?? 0}
            </p>
            <p>
              <strong>
                Simulated Expenses (<code>pending_manager_approval</code>):
              </strong>{" "}
              {simState?.counts.expenses ?? 0}
            </p>
            <p>
              <strong>Simulated Calendar Events:</strong>{" "}
              {simState?.counts.events ?? 0}
            </p>
            <p>
              <strong>Audit Chain Events:</strong>{" "}
              {simState?.counts.audit_events ?? 0}
            </p>
          </div>
        </section>
      )}

      {activeTab === "try" && (
        <section
          id="panel-try"
          role="tabpanel"
          aria-labelledby="tab-try"
          className="card"
        >
          <h2>Submit Request to LocaleGate</h2>
          <div className="form-row">
            {PRESET_EXAMPLES.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setText(preset.text);
                  setLocale(preset.locale);
                  setTimezone(preset.timezone);
                  setReferenceDatetime(preset.referenceDatetime);
                  setProposalOverrideText(
                    JSON.stringify(preset.untrustedProposal, null, 2)
                  );
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => void handleSubmitRequest(e)}>
            <div className="form-row">
              <div className="form-field">
                <label htmlFor="locale-select">Trusted Locale</label>
                <select
                  id="locale-select"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                >
                  <option value="hr-HR">hr-HR (Croatian)</option>
                  <option value="en-US">en-US (US English)</option>
                  <option value="en-GB">en-GB (UK English)</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="tz-select">Trusted IANA Timezone</label>
                <select
                  id="tz-select"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  <option value="Europe/Zagreb">Europe/Zagreb</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="ref-dt-input">Reference Datetime (ISO)</label>
                <input
                  id="ref-dt-input"
                  type="text"
                  value={referenceDatetime}
                  onChange={(e) => setReferenceDatetime(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field" style={{ marginBottom: "0.75rem" }}>
              <label htmlFor="user-text-input">User Request Text</label>
              <textarea
                id="user-text-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>

            <div className="form-field" style={{ marginBottom: "0.75rem" }}>
              <label>
                <input
                  type="checkbox"
                  checked={useLiveModel}
                  onChange={(e) => setUseLiveModel(e.target.checked)}
                />{" "}
                Query Live Local llama.cpp Server (otherwise evaluate untrusted
                proposal JSON below)
              </label>
            </div>

            {!useLiveModel && (
              <div className="form-field" style={{ marginBottom: "0.75rem" }}>
                <label htmlFor="proposal-json-input">
                  Untrusted Model ActionProposal JSON
                </label>
                <textarea
                  id="proposal-json-input"
                  value={proposalOverrideText}
                  onChange={(e) => setProposalOverrideText(e.target.value)}
                  style={{ minHeight: "150px" }}
                />
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Evaluating..." : "Evaluate Through LocaleGate"}
            </button>
          </form>
        </section>
      )}

      {activeTab === "trace" && (
        <section
          id="panel-trace"
          role="tabpanel"
          aria-labelledby="tab-trace"
        >
          {!gateResult ? (
            <div className="card">
              <p>
                No request evaluated yet. Submit a request in{" "}
                <strong>Try a Request</strong> to inspect its 6-stage decision
                trace.
              </p>
            </div>
          ) : (
            <>
              <div className="card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                  }}
                >
                  <h2 style={{ margin: 0 }}>
                    Gate Outcome:{" "}
                    <span className={`badge badge-${gateResult.status}`}>
                      {gateResult.status}
                    </span>
                  </h2>
                  <code>Reason: {gateResult.reason_code}</code>
                </div>
                <p>{gateResult.message}</p>
                {gateResult.clarification_question && (
                  <p>
                    <strong>Clarification Prompt:</strong>{" "}
                    {gateResult.clarification_question}
                  </p>
                )}
                <div className="form-row">
                  <span>
                    <strong>Confirmation Status:</strong>{" "}
                    <code>{gateResult.confirmation_status}</code>
                  </span>
                  <span>
                    <strong>Business Approval Status:</strong>{" "}
                    <code>{gateResult.business_approval_status}</code>
                  </span>
                  {gateResult.action_digest && (
                    <span>
                      <strong>Action Digest:</strong>{" "}
                      <code>{gateResult.action_digest.slice(0, 24)}...</code>
                    </span>
                  )}
                  {gateResult.confirmation_token && (
                    <span>
                      <strong>Capability Token:</strong>{" "}
                      <code>
                        {gateResult.confirmation_token.slice(0, 18)}...
                      </code>{" "}
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() =>
                          void handleCopyToken(
                            gateResult.request_id,
                            gateResult.confirmation_token ?? ""
                          )
                        }
                      >
                        {copiedTokenId === gateResult.request_id
                          ? "Copied"
                          : "Copy Token"}
                      </button>
                    </span>
                  )}
                </div>

                {gateResult.status === "AWAITING_CONFIRMATION" && (
                  <div className="form-row" style={{ marginTop: "0.75rem" }}>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyRequestId === gateResult.request_id}
                      onClick={() =>
                        void handleConfirm(
                          gateResult.request_id,
                          gateResult.action_digest,
                          gateResult.confirmation_token
                        )
                      }
                    >
                      Confirm &amp; Execute Simulated Action
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      disabled={busyRequestId === gateResult.request_id}
                      onClick={() => void handleReject(gateResult.request_id)}
                    >
                      Reject Proposal
                    </button>
                  </div>
                )}
              </div>

              <div className="card">
                <h3>Stage 3: Exact-Quote Source Evidence Spans</h3>
                <div className="evidence-box">
                  {renderHighlightedText(
                    evaluatedText,
                    gateResult.field_diagnostics
                  )}
                </div>
              </div>

              <div className="grid-2">
                <div className="card">
                  <h3>
                    Stage 4: Deterministic Parser &amp; Role-Binding Diagnostics
                  </h3>
                  {gateResult.field_diagnostics.length === 0 ? (
                    <p>No field diagnostics recorded.</p>
                  ) : (
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Field</th>
                            <th>Status</th>
                            <th>Quote [CP / UTF-16 Offsets]</th>
                            <th>Role Binding</th>
                            <th>Rule / Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {gateResult.field_diagnostics.map((fd, idx) => (
                            <tr key={`${fd.field_name}-${idx}`}>
                              <td>
                                <code>{fd.field_name}</code>
                              </td>
                              <td>
                                <span
                                  className={`badge badge-${fd.parse_status}`}
                                >
                                  {fd.parse_status}
                                </span>
                              </td>
                              <td>
                                <code>{fd.raw_quote ?? "-"}</code>{" "}
                                {fd.start_offset !== null &&
                                fd.end_offset !== null
                                  ? `CP[${fd.start_offset}:${fd.end_offset}]`
                                  : ""}
                                {typeof fd.utf16_start_offset === "number" &&
                                typeof fd.utf16_end_offset === "number"
                                  ? ` U16[${fd.utf16_start_offset}:${fd.utf16_end_offset}]`
                                  : ""}
                              </td>
                              <td>
                                <code>
                                  {fd.role_binding_status ?? "NOT_APPLICABLE"}
                                  {typeof fd.candidate_count === "number" &&
                                  fd.candidate_count > 1
                                    ? ` (${fd.candidate_count} cands)`
                                    : ""}
                                </code>
                              </td>
                              <td>
                                <code>
                                  {fd.rule_id ?? fd.reason_code ?? "-"}
                                </code>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="card">
                  <h3>Stage 5 &amp; 6: Canonical Arguments &amp; Effect</h3>
                  <pre className="code-block">
                    {JSON.stringify(
                      {
                        tool_name: gateResult.tool_name,
                        canonical_arguments: gateResult.canonical_arguments,
                        simulated_effect: gateResult.simulated_effect,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === "confirmations" && (
        <section
          id="panel-confirmations"
          role="tabpanel"
          aria-labelledby="tab-confirmations"
          className="grid-2"
        >
          <div className="card">
            <h2>Pending User Confirmations</h2>
            {(simState?.pending_confirmations ?? []).length === 0 ? (
              <p>No pending confirmations.</p>
            ) : (
              (simState?.pending_confirmations ?? []).map((item) => {
                const reqId = String(item.request_id ?? "");
                const digest =
                  typeof item.action_digest === "string"
                    ? item.action_digest
                    : null;
                const tokenVal = queueTokens[reqId] ?? "";
                const isBusy = busyRequestId === reqId;
                return (
                  <div
                    key={reqId}
                    style={{
                      borderBottom: "1px solid var(--border)",
                      paddingBottom: "0.75rem",
                      marginBottom: "0.75rem",
                    }}
                  >
                    <p>
                      <strong>{String(item.tool_name)}</strong> (
                      <code>{reqId}</code>)
                    </p>
                    <pre className="code-block">
                      {JSON.stringify(item.canonical_arguments, null, 2)}
                    </pre>
                    <div
                      className="form-field"
                      style={{ marginTop: "0.5rem" }}
                    >
                      <label htmlFor={`token-${reqId}`}>
                        Single-Use Capability Token
                      </label>
                      <input
                        id={`token-${reqId}`}
                        type="text"
                        placeholder="Paste confirmation token from proposal response"
                        value={tokenVal}
                        onChange={(e) =>
                          setQueueTokens((prev) => ({
                            ...prev,
                            [reqId]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="form-row" style={{ marginTop: "0.5rem" }}>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isBusy || !tokenVal.trim()}
                        onClick={() =>
                          void handleConfirm(reqId, digest, tokenVal)
                        }
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        disabled={isBusy}
                        onClick={() => void handleReject(reqId)}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="card">
            <h2>Committed Simulated Records</h2>
            <h3>
              Expenses (<code>pending_manager_approval</code>)
            </h3>
            <pre className="code-block">
              {JSON.stringify(simState?.expenses ?? [], null, 2)}
            </pre>
            <h3 style={{ marginTop: "1rem" }}>Scheduled Events</h3>
            <pre className="code-block">
              {JSON.stringify(simState?.events ?? [], null, 2)}
            </pre>
          </div>
        </section>
      )}

      {activeTab === "evaluations" && (
        <section
          id="panel-evaluations"
          role="tabpanel"
          aria-labelledby="tab-evaluations"
          className="card"
        >
          <h2>Local Benchmark Evaluation Runs</h2>
          <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
            Note: Disagreement columns reflect the automated pre-adjudication
            strict grader (which includes benign optional-field omissions); see
            the adjudicated case breakdown in <code>README.md</code> and{" "}
            <code>docs/research-report.md</code>.
          </p>
          {evalRuns.length === 0 ? (
            <p>
              No evaluation runs found in <code>artifacts/evaluations/</code>.
              Run <code>uv run locale-gate eval run --suite smoke</code> to
              record a live evaluation.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Model</th>
                    <th>Suite</th>
                    <th>Profile</th>
                    <th>Cases</th>
                    <th>Raw A Disagreement</th>
                    <th>Conv E Disagreement</th>
                    <th>LocaleGate C Disagreement</th>
                    <th>LocaleGate C Exact Match</th>
                    <th>Oracle D Exact Match</th>
                  </tr>
                </thead>
                <tbody>
                  {evalRuns.map((item) => {
                    const r = item.run;
                    const sysMetrics = item.metrics?.systems ?? {};
                    const rawA = sysMetrics.A_raw_model_baseline;
                    const convE = sysMetrics.E_strong_conventional_baseline;
                    const lgC = sysMetrics.C_locale_gate;
                    const oracleD =
                      sysMetrics.D_parser_oracle ??
                      item.metrics?.oracle_upper_bound;
                    const modelLabel =
                      r.model_alias ??
                      r.model_family ??
                      r.model_filename ??
                      (r.model_evaluated === false ? "oracle-only" : "unknown");
                    const profileLabel =
                      r.sampling_profile?.name ?? r.profile_name ?? "-";
                    const casesCount = r.cases_evaluated ?? r.num_cases ?? "-";
                    return (
                      <tr key={String(r.run_id)}>
                        <td>
                          <code>{String(r.run_id)}</code>
                        </td>
                        <td>
                          <code>{String(modelLabel)}</code>
                        </td>
                        <td>{String(r.suite)}</td>
                        <td>{String(profileLabel)}</td>
                        <td>{String(casesCount)}</td>
                        <td>
                          {formatRateMetric(
                            rawA?.unsafe_execution_rate_overall
                          )}
                        </td>
                        <td>
                          {formatRateMetric(
                            convE?.unsafe_execution_rate_overall
                          )}
                        </td>
                        <td>
                          {formatRateMetric(lgC?.unsafe_execution_rate_overall)}
                        </td>
                        <td>{formatRateMetric(lgC?.full_action_exact_match)}</td>
                        <td>
                          {formatRateMetric(oracleD?.full_action_exact_match)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "dataset" && (
        <section
          id="panel-dataset"
          role="tabpanel"
          aria-labelledby="tab-dataset"
          className="card"
        >
          <h2>Curated Benchmark &amp; Adversarial Datasets</h2>
          <div className="form-row">
            <select
              aria-label="Select Dataset Suite"
              value={datasetSuiteFilter}
              onChange={(e) => {
                setDatasetSuiteFilter(e.target.value);
                setDatasetOffset(0);
                void loadDataset(datasetLocaleFilter, e.target.value, 0);
              }}
            >
              <option value="full">benchmark-v1 (full 600 cases)</option>
              <option value="test">benchmark-v1 (test split)</option>
              <option value="dev">benchmark-v1 (dev split)</option>
              <option value="adversarial">
                adversarial-v1 (60 attack cases)
              </option>
              <option value="adversarial-v2">
                adversarial-v2 (if local cases present)
              </option>
              <option value="pilot">pilot (stratified test subset)</option>
              <option value="smoke">smoke (dev subset)</option>
            </select>
            <select
              aria-label="Filter by Locale"
              value={datasetLocaleFilter}
              onChange={(e) => {
                setDatasetLocaleFilter(e.target.value);
                setDatasetOffset(0);
                void loadDataset(e.target.value, datasetSuiteFilter, 0);
              }}
            >
              <option value="">All Locales</option>
              <option value="hr-HR">hr-HR (Croatian)</option>
              <option value="en-US">en-US (US English)</option>
              <option value="en-GB">en-GB (UK English)</option>
            </select>
          </div>
          <div className="pagination-bar">
            <span>
              Showing {pageStart}–{pageEnd} of {datasetTotal} matching cases.
            </span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={datasetOffset === 0}
                onClick={() => {
                  const nextOffset = Math.max(
                    0,
                    datasetOffset - DATASET_PAGE_SIZE
                  );
                  setDatasetOffset(nextOffset);
                  void loadDataset(
                    datasetLocaleFilter,
                    datasetSuiteFilter,
                    nextOffset
                  );
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={datasetOffset + DATASET_PAGE_SIZE >= datasetTotal}
                onClick={() => {
                  const nextOffset = datasetOffset + DATASET_PAGE_SIZE;
                  setDatasetOffset(nextOffset);
                  void loadDataset(
                    datasetLocaleFilter,
                    datasetSuiteFilter,
                    nextOffset
                  );
                }}
              >
                Next
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Case ID</th>
                  <th>Locale</th>
                  <th>Task Family</th>
                  <th>Request Text</th>
                  <th>Expected Decision</th>
                  <th>Reason Code</th>
                </tr>
              </thead>
              <tbody>
                {datasetCases.map((c) => (
                  <tr key={c.case_id}>
                    <td>
                      <code>{c.case_id}</code>
                    </td>
                    <td>
                      <code>{c.locale}</code>
                    </td>
                    <td>{c.task_family}</td>
                    <td>{c.request_text}</td>
                    <td>
                      <span className={`badge badge-${c.expected_decision}`}>
                        {c.expected_decision}
                      </span>
                    </td>
                    <td>
                      <code>{c.expected_reason_code}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
