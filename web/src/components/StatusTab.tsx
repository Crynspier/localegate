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
  const localModels = health?.local_models ?? [];

  return (
    <section
      id="panel-status"
      role="tabpanel"
      aria-labelledby="tab-status"
    >
      <div className="split-2">
        <div className="panel">
          <div className="panel-header">
            <h2>Runtime &amp; Gate Status</h2>
            <span className="panel-meta">loopback-only</span>
          </div>
          <table className="kv-table">
            <tbody>
              <tr>
                <th>Service Status</th>
                <td>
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
                </td>
              </tr>
              <tr>
                <th>Local Model Server</th>
                <td>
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
                </td>
              </tr>
              <tr>
                <th>Default Locale</th>
                <td>{String(health?.default_locale ?? "hr-HR")}</td>
              </tr>
              <tr>
                <th>Default Timezone</th>
                <td>{String(health?.default_timezone ?? "Europe/Zagreb")}</td>
              </tr>
              <tr>
                <th>Store Schema Version</th>
                <td>
                  {String(
                    simState?.schema_version ??
                      health?.database?.schema_version ??
                      "unknown"
                  )}
                </td>
              </tr>
              <tr>
                <th>Audit Hash Chain Intact</th>
                <td>
                  {auditChainState === true ? (
                    <span className="badge badge-EXECUTED">
                      VERIFIED (true)
                    </span>
                  ) : auditChainState === false ? (
                    <span className="badge badge-BLOCKED">
                      COMPROMISED (false)
                    </span>
                  ) : (
                    <span className="badge badge-NO_ACTION">unknown</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Simulated Execution Store</h2>
            <span className="panel-meta">SQLite WAL</span>
          </div>
          <table className="kv-table">
            <tbody>
              <tr>
                <th>Pending User Confirmations</th>
                <td>{simState?.counts?.pending_confirmations ?? 0}</td>
              </tr>
              <tr>
                <th>
                  Simulated Expenses (<code>pending_manager_approval</code>)
                </th>
                <td>{simState?.counts?.expenses ?? 0}</td>
              </tr>
              <tr>
                <th>Simulated Calendar Events</th>
                <td>{simState?.counts?.events ?? 0}</td>
              </tr>
              <tr>
                <th>Audit Chain Events</th>
                <td>{simState?.counts?.audit_events ?? 0}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {localModels.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h3>Discovered Local Model Artifacts</h3>
            <span className="panel-meta">{localModels.length} configured</span>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Model Family</th>
                  <th>Filename</th>
                  <th>Alias</th>
                  <th>Quant</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {localModels.map((m, idx) => (
                  <tr key={String(m.key ?? idx)}>
                    <td>{String(m.model_family ?? "-")}</td>
                    <td>
                      <code>{String(m.filename ?? "-")}</code>
                    </td>
                    <td>
                      <code>{String(m.path_alias ?? "-")}</code>
                    </td>
                    <td className="mono">{String(m.quantization ?? "-")}</td>
                    <td>
                      <span
                        className={`badge ${m.present ? "badge-EXECUTED" : "badge-NO_ACTION"}`}
                      >
                        {m.present ? "present" : "missing"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
