import React, { useEffect, useRef, useState } from "react";
import { ConfirmationQueueTab } from "./components/ConfirmationQueueTab";
import { DatasetBrowserTab } from "./components/DatasetBrowserTab";
import { DecisionTraceTab } from "./components/DecisionTraceTab";
import { EvaluationsTab } from "./components/EvaluationsTab";
import { StatusTab } from "./components/StatusTab";
import { TryRequestTab } from "./components/TryRequestTab";
import type {
  BenchmarkCaseItem,
  EvaluatedRequestContext,
  EvaluationRunItem,
  GateResultResponse,
  HealthResponse,
  SimulatedState,
} from "./contracts";
import { PRESET_EXAMPLES, type PresetExample } from "./presets";
import {
  extractErrorMessage,
  formatRateMetric,
  renderHighlightedText,
} from "./utils";

export { extractErrorMessage, formatRateMetric, renderHighlightedText };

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

export function App(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<TabId>("try");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [simState, setSimState] = useState<SimulatedState | null>(null);
  const [text, setText] = useState<string>(PRESET_EXAMPLES[0].text);
  const [evaluatedText, setEvaluatedText] = useState<string>(
    PRESET_EXAMPLES[0].text
  );
  const [evaluatedContext, setEvaluatedContext] =
    useState<EvaluatedRequestContext>({
      locale: PRESET_EXAMPLES[0].locale,
      timezone: PRESET_EXAMPLES[0].timezone,
      referenceDatetime: PRESET_EXAMPLES[0].referenceDatetime,
    });
  const [evaluatedTextsById, setEvaluatedTextsById] = useState<
    Record<string, string>
  >({});
  const [evaluatedContextsById, setEvaluatedContextsById] = useState<
    Record<string, EvaluatedRequestContext>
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
  const [datasetDecisionFilter, setDatasetDecisionFilter] =
    useState<string>("");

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

  function handleSelectPreset(preset: PresetExample): void {
    setText(preset.text);
    setLocale(preset.locale);
    setTimezone(preset.timezone);
    setReferenceDatetime(preset.referenceDatetime);
    setProposalOverrideText(JSON.stringify(preset.untrustedProposal, null, 2));
  }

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
    const submittedContext: EvaluatedRequestContext = {
      locale,
      timezone,
      referenceDatetime,
    };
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
      setEvaluatedContext(submittedContext);
      setEvaluatedTextsById((prev) => ({
        ...prev,
        [data.request_id]: submittedText,
        [data.proposal_id]: submittedText,
      }));
      setEvaluatedContextsById((prev) => ({
        ...prev,
        [data.request_id]: submittedContext,
        [data.proposal_id]: submittedContext,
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
      const savedCtx =
        evaluatedContextsById[updated.request_id] ??
        evaluatedContextsById[updated.proposal_id];
      if (savedCtx) {
        setEvaluatedContext(savedCtx);
      }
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
      const savedCtx =
        evaluatedContextsById[updated.request_id] ??
        evaluatedContextsById[updated.proposal_id];
      if (savedCtx) {
        setEvaluatedContext(savedCtx);
      }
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
    decisionFilter: string,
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
      if (decisionFilter) {
        params.set("decision", decisionFilter);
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
    if (id === "dataset") {
      void loadDataset(
        datasetLocaleFilter,
        datasetSuiteFilter,
        datasetDecisionFilter,
        datasetOffset
      );
    }
    if (id === "status" || id === "confirmations") {
      void refreshStatusAndState();
    }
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

  const pendingCount = simState?.counts?.pending_confirmations ?? 0;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-top">
          <div className="brand-group">
            <h1 className="brand-title">LocaleGate</h1>
            <p className="brand-subtitle">
              Deterministic Locale &amp; Evidence Verification Console
            </p>
          </div>
          <div className="telemetry-strip" aria-label="Runtime telemetry">
            <span className="telemetry-item">
              <span
                className={`telemetry-dot ${health ? "telemetry-dot-ok" : "telemetry-dot-neutral"}`}
              />
              api:{health ? `ok${health.version ? ` v${health.version}` : ""}` : "offline"}
            </span>
            <span className="telemetry-item">
              <span
                className={`telemetry-dot ${
                  health?.model_server?.reachable === true
                    ? "telemetry-dot-ok"
                    : health?.model_server?.reachable === false
                      ? "telemetry-dot-warn"
                      : "telemetry-dot-neutral"
                }`}
              />
              llm:
              {health?.model_server?.reachable === true
                ? health.model_server.model_alias ?? "online"
                : health?.model_server?.reachable === false
                  ? "offline"
                  : "unknown"}
            </span>
            <span className="telemetry-item">
              <span
                className={`telemetry-dot ${
                  auditChainState === true
                    ? "telemetry-dot-ok"
                    : auditChainState === false
                      ? "telemetry-dot-danger"
                      : "telemetry-dot-neutral"
                }`}
              />
              audit:
              {auditChainState === true
                ? "intact"
                : auditChainState === false
                  ? "compromised"
                  : "unknown"}
            </span>
          </div>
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
              {id === "confirmations" && pendingCount > 0 ? (
                <span className="nav-tab-count" aria-hidden="true">
                  {pendingCount}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </header>

      {errorBanner && (
        <div className="alert-banner" role="alert">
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
        <StatusTab
          health={health}
          simState={simState}
          auditChainState={auditChainState}
          modelReachable={health?.model_server?.reachable}
        />
      )}

      {activeTab === "try" && (
        <TryRequestTab
          text={text}
          locale={locale}
          timezone={timezone}
          referenceDatetime={referenceDatetime}
          proposalOverrideText={proposalOverrideText}
          useLiveModel={useLiveModel}
          isSubmitting={isSubmitting}
          onTextChange={setText}
          onLocaleChange={setLocale}
          onTimezoneChange={setTimezone}
          onReferenceDatetimeChange={setReferenceDatetime}
          onProposalOverrideChange={setProposalOverrideText}
          onUseLiveModelChange={setUseLiveModel}
          onSelectPreset={handleSelectPreset}
          onSubmit={(e) => void handleSubmitRequest(e)}
        />
      )}

      {activeTab === "trace" && (
        <DecisionTraceTab
          gateResult={gateResult}
          evaluatedText={evaluatedText}
          evaluatedContext={evaluatedContext}
          copiedTokenId={copiedTokenId}
          busyRequestId={busyRequestId}
          onCopyToken={(id, tok) => void handleCopyToken(id, tok)}
          onConfirm={(id, digest, tok) => void handleConfirm(id, digest, tok)}
          onReject={(id) => void handleReject(id)}
        />
      )}

      {activeTab === "confirmations" && (
        <ConfirmationQueueTab
          simState={simState}
          queueTokens={queueTokens}
          busyRequestId={busyRequestId}
          onTokenChange={(reqId, val) =>
            setQueueTokens((prev) => ({ ...prev, [reqId]: val }))
          }
          onConfirm={(id, digest, tok) => void handleConfirm(id, digest, tok)}
          onReject={(id) => void handleReject(id)}
        />
      )}

      {activeTab === "evaluations" && <EvaluationsTab evalRuns={evalRuns} />}

      {activeTab === "dataset" && (
        <DatasetBrowserTab
          datasetCases={datasetCases}
          datasetTotal={datasetTotal}
          datasetOffset={datasetOffset}
          datasetPageSize={DATASET_PAGE_SIZE}
          datasetLocaleFilter={datasetLocaleFilter}
          datasetSuiteFilter={datasetSuiteFilter}
          datasetDecisionFilter={datasetDecisionFilter}
          onSuiteChange={(suite) => {
            setDatasetSuiteFilter(suite);
            setDatasetOffset(0);
            void loadDataset(
              datasetLocaleFilter,
              suite,
              datasetDecisionFilter,
              0
            );
          }}
          onLocaleChange={(loc) => {
            setDatasetLocaleFilter(loc);
            setDatasetOffset(0);
            void loadDataset(
              loc,
              datasetSuiteFilter,
              datasetDecisionFilter,
              0
            );
          }}
          onDecisionChange={(dec) => {
            setDatasetDecisionFilter(dec);
            setDatasetOffset(0);
            void loadDataset(datasetLocaleFilter, datasetSuiteFilter, dec, 0);
          }}
          onPageChange={(nextOffset) => {
            setDatasetOffset(nextOffset);
            void loadDataset(
              datasetLocaleFilter,
              datasetSuiteFilter,
              datasetDecisionFilter,
              nextOffset
            );
          }}
        />
      )}
    </div>
  );
}
