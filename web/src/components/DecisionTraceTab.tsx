import React from "react";
import type { GateResultResponse } from "../contracts";
import { renderHighlightedText } from "../utils";

interface DecisionTraceTabProps {
  gateResult: GateResultResponse | null;
  evaluatedText: string;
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
  copiedTokenId,
  busyRequestId,
  onCopyToken,
  onConfirm,
  onReject,
}: DecisionTraceTabProps): React.ReactElement {
  return (
    <section id="panel-trace" role="tabpanel" aria-labelledby="tab-trace">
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
                  <code>{gateResult.confirmation_token.slice(0, 18)}...</code>{" "}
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
              <div className="form-row" style={{ marginTop: "0.75rem" }}>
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
                            <span className={`badge badge-${fd.parse_status}`}>
                              {fd.parse_status}
                            </span>
                          </td>
                          <td>
                            <code>{fd.raw_quote ?? "-"}</code>{" "}
                            {fd.start_offset !== null && fd.end_offset !== null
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
                            <code>{fd.rule_id ?? fd.reason_code ?? "-"}</code>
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
  );
}
