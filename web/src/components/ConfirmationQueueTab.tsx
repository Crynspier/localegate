import React from "react";
import type { SimulatedState } from "../contracts";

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
  return (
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
                <div className="form-field" style={{ marginTop: "0.5rem" }}>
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
                <div className="form-row" style={{ marginTop: "0.5rem" }}>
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
  );
}
