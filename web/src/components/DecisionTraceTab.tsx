import React from "react";
import type {
  EvaluatedRequestContext,
  GateResultResponse,
} from "../contracts";
import {
  formatCanonicalValue,
  getDecisionPostureLabel,
  renderHighlightedText,
} from "../utils";

interface DecisionTraceTabProps {
  gateResult: GateResultResponse | null;
  evaluatedText: string;
  evaluatedContext: EvaluatedRequestContext;
  copiedTokenId: string | null;
  busyRequestId: string | null;
  onCopyToken: (requestId: string, token: string) => void;
  onConfirm: (
    requestId: string,
    actionDigest: string | null,
    confirmationToken?: string | null
  ) => void;
  onReject: (requestId: string) => void;
}

export function DecisionTraceTab({
  gateResult,
  evaluatedText,
  evaluatedContext,
  copiedTokenId,
  busyRequestId,
  onCopyToken,
  onConfirm,
  onReject,
}: DecisionTraceTabProps): React.ReactElement {
  if (!gateResult) {
    return (
      <section id="panel-trace" role="tabpanel" aria-labelledby="tab-trace">
        <div className="panel">
          <div className="panel-header">
            <h2>Verification Trace</h2>
          </div>
          <div className="empty-state">
            No request evaluated yet. Submit a prompt or test vector in{" "}
            <strong>Try a Request</strong> to inspect side-by-side untrusted
            proposal output, exact-quote evidence spans, and canonical parsing
            diffs.
          </div>
        </div>
      </section>
    );
  }

  const posture = getDecisionPostureLabel(gateResult.status);
  const canonicalEntries = Object.entries(gateResult.canonical_arguments ?? {});
  const extractionMode =
    typeof gateResult.telemetry?.extraction_mode === "string"
      ? gateResult.telemetry.extraction_mode
      : null;

  return (
    <section id="panel-trace" role="tabpanel" aria-labelledby="tab-trace">
      {/* Verdict & Trusted Context Artifact */}
      <div className="panel">
        <div className="verdict-bar">
          <div className="verdict-primary">
            <span className={`stamp badge-${gateResult.status}`}>
              {gateResult.status}
            </span>
            <span className="verdict-posture">{posture}</span>
            <code className="verdict-reason">
              Reason: {gateResult.reason_code}
            </code>
          </div>
          <div className="panel-meta">
            tool: <code>{gateResult.tool_name ?? "none"}</code>
          </div>
        </div>

        <div className="context-strip">
          <span>
            <strong>locale</strong>
            {evaluatedContext.locale}
          </span>
          <span>
            <strong>timezone</strong>
            {evaluatedContext.timezone}
          </span>
          <span>
            <strong>reference_dt</strong>
            {evaluatedContext.referenceDatetime}
          </span>
          <span>
            <strong>request</strong>
            {gateResult.request_id}
          </span>
          <span>
            <strong>audit_corr</strong>
            {gateResult.audit_correlation_id}
          </span>
        </div>

        <div className="panel-body">
          <p style={{ margin: "0 0 0.6rem" }}>{gateResult.message}</p>
          {gateResult.clarification_question && (
            <p style={{ margin: "0 0 0.65rem" }}>
              <strong>Clarification Prompt:</strong>{" "}
              {gateResult.clarification_question}
            </p>
          )}

          <div className="toolbar" style={{ marginBottom: 0 }}>
            <span>
              <span className="panel-meta">Confirmation: </span>
              <span className={`badge badge-${gateResult.confirmation_status}`}>
                {gateResult.confirmation_status}
              </span>
            </span>
            <span>
              <span className="panel-meta">Approval: </span>
              <span
                className={`badge badge-${gateResult.business_approval_status}`}
              >
                {gateResult.business_approval_status}
              </span>
            </span>
            {gateResult.action_digest && (
              <span className="panel-meta">
                digest: <code>{gateResult.action_digest.slice(0, 20)}...</code>
              </span>
            )}
            {gateResult.confirmation_token && (
              <span className="panel-meta">
                token:{" "}
                <code>{gateResult.confirmation_token.slice(0, 16)}...</code>{" "}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    onCopyToken(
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
            <div className="toolbar" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
              <button
                type="button"
                className="btn-primary"
                disabled={busyRequestId === gateResult.request_id}
                onClick={() =>
                  onConfirm(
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
                onClick={() => onReject(gateResult.request_id)}
              >
                Reject Proposal
              </button>
            </div>
          )}
        </div>

        {/* Side-by-Side Raw Proposal vs. Exact-Quote Prompt Grounding */}
        <div className="split-pane">
          <div className="split-pane-col">
            <div className="pane-label">
              <span>Untrusted Model Output (Raw Proposal)</span>
              {extractionMode && (
                <code className="panel-meta">{extractionMode}</code>
              )}
            </div>
            {gateResult.untrusted_proposal ? (
              <pre className="code-block">
                {JSON.stringify(gateResult.untrusted_proposal, null, 2)}
              </pre>
            ) : (
              <div className="empty-state" style={{ padding: "0.5rem 0" }}>
                No untrusted proposal payload attached (redacted or rejected
                before proposal parsing).
              </div>
            )}
          </div>

          <div className="split-pane-col">
            <div className="pane-label">
              <span>Exact-Quote Evidence Spans in User Prompt</span>
              <code className="panel-meta">
                {gateResult.field_diagnostics.length} diagnostic
                {gateResult.field_diagnostics.length === 1 ? "" : "s"}
              </code>
            </div>
            <div className="evidence-box">
              {renderHighlightedText(
                evaluatedText,
                gateResult.field_diagnostics
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Monospace Raw vs. Canonical Tabular Diff */}
      <div className="panel">
        <div className="panel-header">
          <h3>Deterministic Parser Diff (Raw Quote → Canonical Value)</h3>
          <span className="panel-meta">
            profile: <code>{evaluatedContext.locale}</code> · tz:{" "}
            <code>{evaluatedContext.timezone}</code>
          </span>
        </div>
        {gateResult.field_diagnostics.length === 0 ? (
          <div className="empty-state">No field diagnostics recorded.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Status</th>
                  <th>Raw Quote → Canonical Value</th>
                  <th>Offsets (CP / UTF-16)</th>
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
                      <span className={`badge badge-${fd.parse_status}`}>
                        {fd.parse_status}
                      </span>
                    </td>
                    <td>
                      <span className="diff-raw">{fd.raw_quote ?? "-"}</span>
                      <span className="diff-arrow">→</span>
                      <span className="diff-canonical">
                        {formatCanonicalValue(fd.canonical_value)}
                      </span>
                    </td>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>
                      {fd.start_offset !== null && fd.end_offset !== null
                        ? `CP[${fd.start_offset}:${fd.end_offset}]`
                        : "-"}
                      {typeof fd.utf16_start_offset === "number" &&
                      typeof fd.utf16_end_offset === "number"
                        ? ` U16[${fd.utf16_start_offset}:${fd.utf16_end_offset}]`
                        : ""}
                    </td>
                    <td>
                      <span
                        className={`badge badge-${fd.role_binding_status ?? "NOT_APPLICABLE"}`}
                      >
                        {fd.role_binding_status ?? "NOT_APPLICABLE"}
                      </span>
                      {typeof fd.candidate_count === "number" &&
                      fd.candidate_count > 1 ? (
                        <span className="panel-meta">
                          {" "}
                          ({fd.candidate_count} cands)
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <code>{fd.rule_id ?? fd.reason_code ?? "-"}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Canonical Arguments & Execution Receipt */}
      <div className="panel">
        <div className="panel-header">
          <h3>Canonical Arguments &amp; Audit Receipt</h3>
          <span className="panel-meta">
            proposal: <code>{gateResult.proposal_id}</code>
          </span>
        </div>
        <div className="split-pane" style={{ borderTop: "none" }}>
          <div className="split-pane-col">
            <div className="pane-label">
              <span>Canonical Tool Arguments</span>
              <code className="panel-meta">{gateResult.tool_name ?? "none"}</code>
            </div>
            {canonicalEntries.length === 0 ? (
              <div className="empty-state" style={{ padding: "0.4rem 0" }}>
                No canonical arguments emitted (fail-closed or no-action).
              </div>
            ) : (
              <table className="kv-table">
                <tbody>
                  {canonicalEntries.map(([k, v]) => (
                    <tr key={k}>
                      <th>{k}</th>
                      <td>{formatCanonicalValue(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="split-pane-col">
            <div className="pane-label">
              <span>Simulated Execution Effect</span>
            </div>
            {gateResult.simulated_effect ? (
              <table className="kv-table">
                <tbody>
                  <tr>
                    <th>record_id</th>
                    <td>{gateResult.simulated_effect.record_id}</td>
                  </tr>
                  <tr>
                    <th>confirmation_status</th>
                    <td>{gateResult.simulated_effect.confirmation_status}</td>
                  </tr>
                  <tr>
                    <th>business_approval_status</th>
                    <td>
                      {gateResult.simulated_effect.business_approval_status}
                    </td>
                  </tr>
                  <tr>
                    <th>created_at_utc</th>
                    <td>{gateResult.simulated_effect.created_at_utc}</td>
                  </tr>
                  <tr>
                    <th>idempotent_replay</th>
                    <td>
                      {String(gateResult.simulated_effect.idempotent_replay)}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <div className="empty-state" style={{ padding: "0.4rem 0" }}>
                No simulated state committed. Writes remain held until explicit
                single-use capability-token confirmation.
              </div>
            )}
          </div>
        </div>

        <details className="disclosure">
          <summary>Raw GateResult JSON payload</summary>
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
        </details>
      </div>
    </section>
  );
}
