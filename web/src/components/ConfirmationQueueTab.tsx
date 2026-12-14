import React from "react";
import type { SimulatedState } from "../contracts";
import { formatCanonicalValue } from "../utils";

interface ConfirmationQueueTabProps {
  simState: SimulatedState | null;
  queueTokens: Record<string, string>;
  busyRequestId: string | null;
  onTokenChange: (requestId: string, token: string) => void;
  onConfirm: (
    requestId: string,
    actionDigest: string | null,
    confirmationToken?: string | null
  ) => void;
  onReject: (requestId: string) => void;
}

export function ConfirmationQueueTab({
  simState,
  queueTokens,
  busyRequestId,
  onTokenChange,
  onConfirm,
  onReject,
}: ConfirmationQueueTabProps): React.ReactElement {
  const pending = simState?.pending_confirmations ?? [];
  const expenses = simState?.expenses ?? [];
  const events = simState?.events ?? [];

  return (
    <section
      id="panel-confirmations"
      role="tabpanel"
      aria-labelledby="tab-confirmations"
    >
      {/* Pending Queue */}
      <div className="panel">
        <div className="panel-header">
          <h2>Pending User Confirmations</h2>
          <span className="panel-meta">
            {simState?.counts?.pending_confirmations ?? 0} pending · audit chain:{" "}
            {simState?.audit_chain_intact === true
              ? "VERIFIED"
              : simState?.audit_chain_intact === false
                ? "COMPROMISED"
                : "unknown"}
          </span>
        </div>

        {pending.length === 0 ? (
          <div className="empty-state">
            No pending confirmations. Submit a valid write request in{" "}
            <strong>Try a Request</strong> to queue an action with a single-use
            capability token.
          </div>
        ) : (
          pending.map((item) => {
            const reqId = String(item.request_id ?? "");
            const digest =
              typeof item.action_digest === "string"
                ? item.action_digest
                : null;
            const tokenVal = queueTokens[reqId] ?? "";
            const isBusy = busyRequestId === reqId;
            const canonObj =
              item.canonical_arguments &&
              typeof item.canonical_arguments === "object"
                ? (item.canonical_arguments as Record<string, unknown>)
                : {};
            return (
              <div key={reqId} className="queue-item">
                <div className="queue-item-head">
                  <div>
                    <span className="badge badge-AWAITING_CONFIRMATION">
                      AWAITING_CONFIRMATION
                    </span>{" "}
                    <strong className="mono">{String(item.tool_name)}</strong>{" "}
                    <code className="panel-meta">{reqId}</code>
                  </div>
                  {digest && (
                    <code className="panel-meta">
                      digest: {digest.slice(0, 20)}...
                    </code>
                  )}
                </div>

                <table className="kv-table" style={{ marginBottom: "0.65rem" }}>
                  <tbody>
                    {Object.entries(canonObj).map(([k, v]) => (
                      <tr key={k}>
                        <th>{k}</th>
                        <td>{formatCanonicalValue(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="form-row" style={{ marginBottom: "0.5rem" }}>
                  <div className="form-field">
                    <label htmlFor={`token-${reqId}`}>
                      Single-Use Capability Token
                    </label>
                    <input
                      id={`token-${reqId}`}
                      type="text"
                      placeholder="Paste confirmation token from proposal response"
                      value={tokenVal}
                      onChange={(e) => onTokenChange(reqId, e.target.value)}
                    />
                  </div>
                </div>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={isBusy || !tokenVal.trim()}
                    onClick={() => onConfirm(reqId, digest, tokenVal)}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={isBusy}
                    onClick={() => onReject(reqId)}
                  >
                    Reject
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Committed Simulated Ledgers */}
      <div className="split-2">
        <div className="panel">
          <div className="panel-header">
            <h3>
              Committed Expenses (<code>pending_manager_approval</code>)
            </h3>
            <span className="panel-meta">
              {simState?.counts?.expenses ?? 0} total
            </span>
          </div>
          {expenses.length === 0 ? (
            <div className="empty-state">No committed simulated expenses.</div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Record ID</th>
                    <th className="num">Amount</th>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Approval</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((exp, idx) => (
                    <tr key={String(exp.record_id ?? idx)}>
                      <td>
                        <code>{String(exp.record_id ?? "-")}</code>
                      </td>
                      <td className="num">
                        {String(exp.amount ?? "-")} {String(exp.currency ?? "")}
                      </td>
                      <td className="mono">
                        {String(exp.expense_date ?? "-")}
                      </td>
                      <td>
                        <code>{String(exp.category ?? "other")}</code>
                      </td>
                      <td>
                        <span
                          className={`badge badge-${String(exp.business_approval_status ?? "pending_manager_approval")}`}
                        >
                          {String(exp.business_approval_status ?? "-")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3>Committed Calendar Events</h3>
            <span className="panel-meta">
              {simState?.counts?.events ?? 0} total
            </span>
          </div>
          {events.length === 0 ? (
            <div className="empty-state">No committed simulated events.</div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Record ID</th>
                    <th>Title</th>
                    <th>Start → End</th>
                    <th>Timezone</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((evt, idx) => (
                    <tr key={String(evt.record_id ?? idx)}>
                      <td>
                        <code>{String(evt.record_id ?? "-")}</code>
                      </td>
                      <td>{String(evt.title ?? "-")}</td>
                      <td className="mono">
                        {String(evt.start_datetime ?? "-")} →{" "}
                        {String(evt.end_datetime ?? "-")}
                      </td>
                      <td>
                        <code>{String(evt.timezone ?? "-")}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
