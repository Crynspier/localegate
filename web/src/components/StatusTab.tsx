import React from "react";
import type { HealthResponse, SimulatedState } from "../contracts";

interface StatusTabProps {
  health: HealthResponse | null;
  simState: SimulatedState | null;
  auditChainState: boolean | null;
  modelReachable?: boolean;
}

export function StatusTab({
  health,
  simState,
  auditChainState,
  modelReachable,
}: StatusTabProps): React.ReactElement {
  return (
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
            <span className="badge badge-NO_ACTION">offline / unreachable</span>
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
  );
}
