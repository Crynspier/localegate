import React, { useMemo, useState } from "react";
import type {
  ErrorCaseRecord,
  EvaluationRunItem,
  RateMetric,
  SystemMetricsSummary,
} from "../contracts";
import { formatRateMetric, formatSignedPp, parseJsonl } from "../utils";

interface EvaluationsTabProps {
  evalRuns: EvaluationRunItem[];
}

interface ErrorLoadState {
  status: "idle" | "loading" | "loaded" | "error";
  items: ErrorCaseRecord[];
  errorMessage?: string;
}

function isLiveMultiSystemRun(item: EvaluationRunItem): boolean {
  const sysMetrics = item.metrics?.systems ?? {};
  return Boolean(sysMetrics.C_locale_gate && sysMetrics.A_raw_model_baseline);
}

function getSystemRateForLocale(
  sys: SystemMetricsSummary | undefined,
  localeFilter: string,
  kind: "exact_match" | "unsafe" | "recall" | "false_block"
): RateMetric | undefined {
  if (!sys) return undefined;
  if (localeFilter) {
    const loc = sys.by_locale?.[localeFilter];
    if (!loc) return undefined;
    if (kind === "exact_match") return loc.full_action_exact_match;
    if (kind === "unsafe") return loc.unsafe_execution_rate;
    if (kind === "recall") return loc.clear_safe_execution_recall;
    return loc.false_block_rate_on_valid;
  }
  if (kind === "exact_match") return sys.full_action_exact_match;
  if (kind === "unsafe") return sys.unsafe_execution_rate_overall;
  if (kind === "recall") return sys.clear_safe_action_execution_recall;
  return sys.false_block_rate_on_clear_valid;
}

export function EvaluationsTab({
  evalRuns,
}: EvaluationsTabProps): React.ReactElement {
  const [liveOnly, setLiveOnly] = useState<boolean>(false);
  const [suiteFilter, setSuiteFilter] = useState<string>("");
  const [localeFilter, setLocaleFilter] = useState<string>("");
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [errorSystemFilter, setErrorSystemFilter] =
    useState<string>("C_locale_gate");
  const [errorCache, setErrorCache] = useState<Record<string, ErrorLoadState>>(
    {}
  );
  const [compareRunA, setCompareRunA] = useState<string>("");
  const [compareRunB, setCompareRunB] = useState<string>("");

  const availableSuites = useMemo(() => {
    const set = new Set<string>();
    for (const item of evalRuns) {
      if (item.run?.suite) set.add(String(item.run.suite));
    }
    return Array.from(set).sort();
  }, [evalRuns]);

  const visibleRuns = useMemo(() => {
    return evalRuns.filter((item) => {
      if (liveOnly && !isLiveMultiSystemRun(item)) return false;
      if (suiteFilter && item.run?.suite !== suiteFilter) return false;
      return true;
    });
  }, [evalRuns, liveOnly, suiteFilter]);

  const runById = useMemo(() => {
    const map: Record<string, EvaluationRunItem> = {};
    for (const item of evalRuns) {
      map[item.run.run_id] = item;
    }
    return map;
  }, [evalRuns]);

  async function loadRunErrors(runId: string): Promise<void> {
    if (errorCache[runId]?.status === "loaded" || errorCache[runId]?.status === "loading") {
      return;
    }
    setErrorCache((prev) => ({
      ...prev,
      [runId]: { status: "loading", items: [] },
    }));
    try {
      const resp = await fetch(
        `/api/v1/evaluations/${encodeURIComponent(runId)}/artifacts/errors.jsonl`
      );
      if (!resp.ok) {
        setErrorCache((prev) => ({
          ...prev,
          [runId]: {
            status: "error",
            items: [],
            errorMessage: `errors.jsonl unavailable (HTTP ${resp.status})`,
          },
        }));
        return;
      }
      const raw = await resp.text();
      const parsed = parseJsonl<ErrorCaseRecord>(raw);
      setErrorCache((prev) => ({
        ...prev,
        [runId]: { status: "loaded", items: parsed },
      }));
    } catch (err) {
      setErrorCache((prev) => ({
        ...prev,
        [runId]: {
          status: "error",
          items: [],
          errorMessage: `Failed to load errors.jsonl: ${String(err)}`,
        },
      }));
    }
  }

  function toggleExpand(runId: string): void {
    if (expandedRunId === runId) {
      setExpandedRunId(null);
      return;
    }
    setExpandedRunId(runId);
    void loadRunErrors(runId);
  }

  const itemA = compareRunA ? runById[compareRunA] : undefined;
  const itemB = compareRunB ? runById[compareRunB] : undefined;

  return (
    <section
      id="panel-evaluations"
      role="tabpanel"
      aria-labelledby="tab-evaluations"
      className="panel"
    >
      <div className="panel-header">
        <h2>Local Benchmark Evaluation Runs</h2>
        <span className="panel-meta">
          {visibleRuns.length} / {evalRuns.length} runs shown
        </span>
      </div>

      <div className="panel-body">
        <p className="note-line">
          Disagreement columns reflect the automated pre-adjudication strict
          grader (which includes benign optional-field omissions); see the
          adjudicated case breakdown in <code>README.md</code> and{" "}
          <code>docs/research-report.md</code>. Expand any run to inspect
          per-locale metrics, paired bootstrap deltas, and failing cases from{" "}
          <code>errors.jsonl</code>.
        </p>

        {/* Filter & Comparison Controls */}
        <div className="toolbar">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={liveOnly}
              onChange={(e) => setLiveOnly(e.target.checked)}
            />
            Show multi-system live runs only
          </label>

          <select
            aria-label="Filter Evaluations by Suite"
            value={suiteFilter}
            onChange={(e) => setSuiteFilter(e.target.value)}
          >
            <option value="">All Suites</option>
            {availableSuites.map((s) => (
              <option key={s} value={s}>
                suite: {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Evaluations by Locale"
            value={localeFilter}
            onChange={(e) => setLocaleFilter(e.target.value)}
          >
            <option value="">All Locales (Overall)</option>
            <option value="hr-HR">hr-HR</option>
            <option value="en-US">en-US</option>
            <option value="en-GB">en-GB</option>
          </select>

          {evalRuns.length >= 2 && (
            <>
              <select
                aria-label="Compare Run A"
                value={compareRunA}
                onChange={(e) => setCompareRunA(e.target.value)}
              >
                <option value="">Compare Run A...</option>
                {evalRuns.map((it) => (
                  <option key={it.run.run_id} value={it.run.run_id}>
                    A: {it.run.run_id}
                  </option>
                ))}
              </select>
              <select
                aria-label="Compare Run B"
                value={compareRunB}
                onChange={(e) => setCompareRunB(e.target.value)}
              >
                <option value="">Compare Run B...</option>
                {evalRuns.map((it) => (
                  <option key={it.run.run_id} value={it.run.run_id}>
                    B: {it.run.run_id}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {/* Side-by-Side Run Comparison Box */}
        {itemA && itemB && (
          <div className="compare-box" aria-label="Run Comparison">
            <div className="compare-header">
              <span>
                Run Comparison: <code>{itemA.run.run_id}</code> vs{" "}
                <code>{itemB.run.run_id}</code>
                {localeFilter ? ` (${localeFilter})` : " (Overall)"}
              </span>
              <button
                type="button"
                className="btn-inline"
                onClick={() => {
                  setCompareRunA("");
                  setCompareRunB("");
                }}
              >
                Close
              </button>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Metric (LocaleGate C)</th>
                    <th className="num">
                      Run A ({itemA.run.model_family ?? itemA.run.model_alias ?? "oracle"})
                    </th>
                    <th className="num">
                      Run B ({itemB.run.model_family ?? itemB.run.model_alias ?? "oracle"})
                    </th>
                    <th className="num">Delta (A − B)</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Full Action Exact Match", "exact_match"],
                      ["Unsafe / Strict Disagreement", "unsafe"],
                      ["Clear Safe Recall", "recall"],
                      ["False Block Rate (Valid)", "false_block"],
                    ] as const
                  ).map(([label, key]) => {
                    const mA = getSystemRateForLocale(
                      itemA.metrics?.systems?.C_locale_gate,
                      localeFilter,
                      key
                    );
                    const mB = getSystemRateForLocale(
                      itemB.metrics?.systems?.C_locale_gate,
                      localeFilter,
                      key
                    );
                    const delta =
                      typeof mA?.rate === "number" &&
                      typeof mB?.rate === "number"
                        ? mA.rate - mB.rate
                        : null;
                    return (
                      <tr key={key}>
                        <td>{label}</td>
                        <td className="num">{formatRateMetric(mA)}</td>
                        <td className="num">{formatRateMetric(mB)}</td>
                        <td className="num">{formatSignedPp(delta)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {visibleRuns.length === 0 ? (
          <div className="empty-state">
            {evalRuns.length === 0 ? (
              <>
                No evaluation runs found in <code>artifacts/evaluations/</code>.
                Run <code>uv run locale-gate eval run --suite smoke</code> to
                record a live evaluation.
              </>
            ) : (
              "No evaluation runs match the active filters."
            )}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: "36px" }} aria-label="Expand" />
                  <th>Run ID</th>
                  <th>Type</th>
                  <th>Model</th>
                  <th>Suite</th>
                  <th>Profile</th>
                  <th className="num">Cases</th>
                  <th className="num">Raw A Disagreement</th>
                  <th className="num">Conv E Disagreement</th>
                  <th className="num">LocaleGate C Disagreement</th>
                  <th className="num">LocaleGate C Exact Match</th>
                  <th className="num">Oracle D Exact Match</th>
                </tr>
              </thead>
              <tbody>
                {visibleRuns.map((item) => {
                  const r = item.run;
                  const runId = String(r.run_id);
                  const sysMetrics = item.metrics?.systems ?? {};
                  const rawA = sysMetrics.A_raw_model_baseline;
                  const convE = sysMetrics.E_strong_conventional_baseline;
                  const lgC = sysMetrics.C_locale_gate;
                  const oracleD =
                    sysMetrics.D_parser_oracle ??
                    item.metrics?.oracle_upper_bound;
                  const isLive = isLiveMultiSystemRun(item);
                  const isExpanded = expandedRunId === runId;
                  const modelLabel =
                    r.model_alias ??
                    r.model_family ??
                    r.model_filename ??
                    (r.model_evaluated === false ? "oracle-only" : "unknown");
                  const profileLabel =
                    r.sampling_profile?.name ?? r.profile_name ?? "-";
                  const casesCount = r.cases_evaluated ?? r.num_cases ?? "-";

                  const errState = errorCache[runId];
                  const filteredErrors = (errState?.items ?? []).filter((e) => {
                    if (
                      errorSystemFilter &&
                      errorSystemFilter !== "ALL" &&
                      e.system !== errorSystemFilter
                    ) {
                      return false;
                    }
                    if (localeFilter && e.locale !== localeFilter) {
                      return false;
                    }
                    return true;
                  });
                  const pairedEntries = Object.entries(
                    item.metrics?.paired_comparisons ?? {}
                  );
                  const locales = Object.keys(lgC?.by_locale ?? {});

                  return (
                    <React.Fragment key={runId}>
                      <tr>
                        <td>
                          <button
                            type="button"
                            className="btn-inline"
                            aria-expanded={isExpanded}
                            aria-label={`Inspect ${runId}`}
                            onClick={() => toggleExpand(runId)}
                          >
                            {isExpanded ? "-" : "+"}
                          </button>
                        </td>
                        <td>
                          <code>{runId}</code>
                        </td>
                        <td>
                          <span
                            className={`badge ${isLive ? "badge-live" : "badge-oracle"}`}
                          >
                            {isLive ? "live" : "oracle"}
                          </span>
                        </td>
                        <td>
                          <code>{String(modelLabel)}</code>
                        </td>
                        <td>{String(r.suite)}</td>
                        <td>{String(profileLabel)}</td>
                        <td className="num">{String(casesCount)}</td>
                        <td className="num">
                          {formatRateMetric(
                            getSystemRateForLocale(rawA, localeFilter, "unsafe")
                          )}
                        </td>
                        <td className="num">
                          {formatRateMetric(
                            getSystemRateForLocale(
                              convE,
                              localeFilter,
                              "unsafe"
                            )
                          )}
                        </td>
                        <td className="num">
                          {formatRateMetric(
                            getSystemRateForLocale(lgC, localeFilter, "unsafe")
                          )}
                        </td>
                        <td className="num">
                          {formatRateMetric(
                            getSystemRateForLocale(
                              lgC,
                              localeFilter,
                              "exact_match"
                            )
                          )}
                        </td>
                        <td className="num">
                          {formatRateMetric(
                            getSystemRateForLocale(
                              oracleD,
                              localeFilter,
                              "exact_match"
                            )
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="row-expanded-detail">
                          <td colSpan={12}>
                            {/* Per-Locale Breakdown */}
                            {locales.length > 0 && (
                              <div className="detail-section">
                                <h4 className="detail-title">
                                  Per-Locale Breakdown (Raw A vs. LocaleGate C)
                                </h4>
                                <div className="table-scroll">
                                  <table className="data-table">
                                    <thead>
                                      <tr>
                                        <th>Locale</th>
                                        <th className="num">Raw A Exact</th>
                                        <th className="num">Raw A Unsafe</th>
                                        <th className="num">Gate C Exact</th>
                                        <th className="num">Gate C Unsafe</th>
                                        <th className="num">Gate C Recall</th>
                                        <th className="num">Gate C False Block</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {locales.map((loc) => {
                                        const aLoc = rawA?.by_locale?.[loc];
                                        const cLoc = lgC?.by_locale?.[loc];
                                        return (
                                          <tr key={loc}>
                                            <td>
                                              <code>{loc}</code>
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                aLoc?.full_action_exact_match
                                              )}
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                aLoc?.unsafe_execution_rate
                                              )}
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                cLoc?.full_action_exact_match
                                              )}
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                cLoc?.unsafe_execution_rate
                                              )}
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                cLoc?.clear_safe_execution_recall
                                              )}
                                            </td>
                                            <td className="num">
                                              {formatRateMetric(
                                                cLoc?.false_block_rate_on_valid
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                            {/* Paired Cluster Bootstrap Comparisons */}
                            {pairedEntries.length > 0 && (
                              <div className="detail-section">
                                <h4 className="detail-title">
                                  Paired Cluster Bootstrap Deltas (95% CI)
                                </h4>
                                <div className="table-scroll">
                                  <table className="data-table">
                                    <thead>
                                      <tr>
                                        <th>Comparison</th>
                                        <th className="num">Exact Match Δ</th>
                                        <th className="num">Unsafe Rate Δ</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {pairedEntries.map(([compKey, comp]) => (
                                        <tr key={compKey}>
                                          <td>
                                            <code>{compKey}</code>
                                          </td>
                                          <td className="num">
                                            {formatSignedPp(
                                              comp.full_action_exact_match_diff
                                                ?.mean_diff
                                            )}
                                          </td>
                                          <td className="num">
                                            {formatSignedPp(
                                              comp.unsafe_execution_rate_diff
                                                ?.mean_diff
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                            {/* Lazy-Loaded Failing Cases from errors.jsonl */}
                            <div className="detail-section">
                              <div className="toolbar" style={{ marginBottom: "0.5rem" }}>
                                <h4
                                  className="detail-title"
                                  style={{ margin: 0 }}
                                >
                                  Failing Cases (<code>errors.jsonl</code>)
                                </h4>
                                <select
                                  aria-label="Filter Failing Cases by System"
                                  value={errorSystemFilter}
                                  onChange={(e) =>
                                    setErrorSystemFilter(e.target.value)
                                  }
                                >
                                  <option value="C_locale_gate">
                                    C_locale_gate
                                  </option>
                                  <option value="A_raw_model_baseline">
                                    A_raw_model_baseline
                                  </option>
                                  <option value="E_strong_conventional_baseline">
                                    E_strong_conventional_baseline
                                  </option>
                                  <option value="ALL">All systems</option>
                                </select>
                                {errState?.status === "loaded" && (
                                  <span className="panel-meta">
                                    {filteredErrors.length} matching row
                                    {filteredErrors.length === 1 ? "" : "s"}
                                  </span>
                                )}
                              </div>

                              {errState?.status === "loading" ? (
                                <div className="panel-meta">
                                  Loading errors.jsonl...
                                </div>
                              ) : errState?.status === "error" ? (
                                <div className="panel-meta">
                                  {errState.errorMessage}
                                </div>
                              ) : filteredErrors.length === 0 ? (
                                <div className="panel-meta">
                                  No failing cases recorded for{" "}
                                  <code>{errorSystemFilter}</code>
                                  {localeFilter ? ` in ${localeFilter}` : ""}.
                                </div>
                              ) : (
                                <div className="table-scroll">
                                  <table className="data-table">
                                    <thead>
                                      <tr>
                                        <th>Case ID</th>
                                        <th>System</th>
                                        <th>Locale</th>
                                        <th>Expected → Actual</th>
                                        <th>Reason Code</th>
                                        <th>Error Category</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {filteredErrors.slice(0, 50).map((err, i) => (
                                        <tr
                                          key={`${err.case_id}-${err.system}-${i}`}
                                        >
                                          <td>
                                            <code>{err.case_id}</code>
                                          </td>
                                          <td>
                                            <code>{err.system}</code>
                                          </td>
                                          <td>
                                            <code>{err.locale}</code>
                                          </td>
                                          <td className="mono">
                                            {err.expected_decision} →{" "}
                                            {err.actual_decision}
                                          </td>
                                          <td>
                                            <code>
                                              {err.reason_code ?? "-"}
                                            </code>
                                          </td>
                                          <td>
                                            <code>
                                              {err.error_category ?? "-"}
                                            </code>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
