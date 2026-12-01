import React, { useState } from "react";
import type { EvaluationRunItem } from "../contracts";
import { formatRateMetric } from "../utils";

interface EvaluationsTabProps {
  evalRuns: EvaluationRunItem[];
}

function isLiveMultiSystemRun(item: EvaluationRunItem): boolean {
  const sysMetrics = item.metrics?.systems ?? {};
  return Boolean(
    sysMetrics.C_locale_gate && sysMetrics.A_raw_model_baseline
  );
}

export function EvaluationsTab({
  evalRuns,
}: EvaluationsTabProps): React.ReactElement {
  const [liveOnly, setLiveOnly] = useState<boolean>(false);

  const visibleRuns = liveOnly
    ? evalRuns.filter(isLiveMultiSystemRun)
    : evalRuns;

  return (
    <section
      id="panel-evaluations"
      role="tabpanel"
      aria-labelledby="tab-evaluations"
      className="card"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <h2 style={{ margin: 0 }}>Local Benchmark Evaluation Runs</h2>
        <label style={{ fontSize: "0.85rem", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={liveOnly}
            onChange={(e) => setLiveOnly(e.target.checked)}
          />{" "}
          Show multi-system live runs only
        </label>
      </div>
      <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
        Note: Disagreement columns reflect the automated pre-adjudication strict
        grader (which includes benign optional-field omissions); see the
        adjudicated case breakdown in <code>README.md</code> and{" "}
        <code>docs/research-report.md</code>.
      </p>
      {visibleRuns.length === 0 ? (
        <p>
          {evalRuns.length === 0 ? (
            <>
              No evaluation runs found in <code>artifacts/evaluations/</code>.
              Run <code>uv run locale-gate eval run --suite smoke</code> to
              record a live evaluation.
            </>
          ) : (
            "No multi-system live runs match the active filter."
          )}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Type</th>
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
              {visibleRuns.map((item) => {
                const r = item.run;
                const sysMetrics = item.metrics?.systems ?? {};
                const rawA = sysMetrics.A_raw_model_baseline;
                const convE = sysMetrics.E_strong_conventional_baseline;
                const lgC = sysMetrics.C_locale_gate;
                const oracleD =
                  sysMetrics.D_parser_oracle ??
                  item.metrics?.oracle_upper_bound;
                const isLive = isLiveMultiSystemRun(item);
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
                      <span
                        className={`badge ${isLive ? "badge-EXECUTED" : "badge-NO_ACTION"}`}
                      >
                        {isLive ? "live" : "oracle"}
                      </span>
                    </td>
                    <td>
                      <code>{String(modelLabel)}</code>
                    </td>
                    <td>{String(r.suite)}</td>
                    <td>{String(profileLabel)}</td>
                    <td>{String(casesCount)}</td>
                    <td>
                      {formatRateMetric(rawA?.unsafe_execution_rate_overall)}
                    </td>
                    <td>
                      {formatRateMetric(convE?.unsafe_execution_rate_overall)}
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
  );
}
