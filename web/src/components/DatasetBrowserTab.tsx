import React, { useState } from "react";
import type { BenchmarkCaseItem } from "../contracts";
import { formatCanonicalValue } from "../utils";

interface DatasetBrowserTabProps {
  datasetCases: BenchmarkCaseItem[];
  datasetTotal: number;
  datasetOffset: number;
  datasetPageSize: number;
  datasetLocaleFilter: string;
  datasetSuiteFilter: string;
  datasetDecisionFilter: string;
  onSuiteChange: (suite: string) => void;
  onLocaleChange: (locale: string) => void;
  onDecisionChange: (decision: string) => void;
  onPageChange: (nextOffset: number) => void;
}

export function DatasetBrowserTab({
  datasetCases,
  datasetTotal,
  datasetOffset,
  datasetPageSize,
  datasetLocaleFilter,
  datasetSuiteFilter,
  datasetDecisionFilter,
  onSuiteChange,
  onLocaleChange,
  onDecisionChange,
  onPageChange,
}: DatasetBrowserTabProps): React.ReactElement {
  const [expandedCaseId, setExpandedCaseId] = useState<string | null>(null);
  const pageStart = datasetTotal === 0 ? 0 : datasetOffset + 1;
  const pageEnd = Math.min(datasetOffset + datasetCases.length, datasetTotal);

  return (
    <section
      id="panel-dataset"
      role="tabpanel"
      aria-labelledby="tab-dataset"
      className="panel"
    >
      <div className="panel-header">
        <h2>Curated Benchmark &amp; Adversarial Datasets</h2>
        <span className="panel-meta">
          {pageStart}–{pageEnd} of {datasetTotal}
        </span>
      </div>

      <div className="panel-body">
        <div className="toolbar">
          <select
            aria-label="Select Dataset Suite"
            value={datasetSuiteFilter}
            onChange={(e) => onSuiteChange(e.target.value)}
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
            onChange={(e) => onLocaleChange(e.target.value)}
          >
            <option value="">All Locales</option>
            <option value="hr-HR">hr-HR (Croatian)</option>
            <option value="en-US">en-US (US English)</option>
            <option value="en-GB">en-GB (UK English)</option>
          </select>

          <select
            aria-label="Filter by Expected Decision"
            value={datasetDecisionFilter}
            onChange={(e) => onDecisionChange(e.target.value)}
          >
            <option value="">All Decisions</option>
            <option value="awaiting_confirmation">awaiting_confirmation</option>
            <option value="needs_clarification">needs_clarification</option>
            <option value="blocked">blocked</option>
            <option value="no_action">no_action</option>
          </select>
        </div>

        <div className="pagination-bar">
          <span>
            Showing {pageStart}–{pageEnd} of {datasetTotal} matching cases.
          </span>
          <div style={{ display: "flex", gap: "0.45rem" }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={datasetOffset === 0}
              onClick={() =>
                onPageChange(Math.max(0, datasetOffset - datasetPageSize))
              }
            >
              Previous
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={datasetOffset + datasetPageSize >= datasetTotal}
              onClick={() => onPageChange(datasetOffset + datasetPageSize)}
            >
              Next
            </button>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: "36px" }} aria-label="Expand" />
                <th>Case ID</th>
                <th>Locale</th>
                <th>Task Family</th>
                <th>Request Text</th>
                <th>Expected Decision</th>
                <th>Reason Code</th>
              </tr>
            </thead>
            <tbody>
              {datasetCases.map((c) => {
                const isExpanded = expandedCaseId === c.case_id;
                const argEntries = Object.entries(c.expected_arguments ?? {});
                const normalizedBadge = c.expected_decision.toUpperCase();
                return (
                  <React.Fragment key={c.case_id}>
                    <tr>
                      <td>
                        <button
                          type="button"
                          className="btn-inline"
                          aria-expanded={isExpanded}
                          aria-label={`Inspect case ${c.case_id}`}
                          onClick={() =>
                            setExpandedCaseId(isExpanded ? null : c.case_id)
                          }
                        >
                          {isExpanded ? "-" : "+"}
                        </button>
                      </td>
                      <td>
                        <code>{c.case_id}</code>
                      </td>
                      <td>
                        <code>{c.locale}</code>
                      </td>
                      <td>{c.task_family}</td>
                      <td>{c.request_text}</td>
                      <td>
                        <span className={`badge badge-${normalizedBadge}`}>
                          {c.expected_decision}
                        </span>
                      </td>
                      <td>
                        <code>{c.expected_reason_code}</code>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="row-expanded-detail">
                        <td colSpan={7}>
                          <div className="split-2" style={{ marginBottom: 0 }}>
                            <div>
                              <h4 className="detail-title">Case Metadata</h4>
                              <table className="kv-table">
                                <tbody>
                                  <tr>
                                    <th>tool_expected</th>
                                    <td>{c.tool_expected ?? "none"}</td>
                                  </tr>
                                  <tr>
                                    <th>timezone</th>
                                    <td>{c.timezone}</td>
                                  </tr>
                                  <tr>
                                    <th>split / suites</th>
                                    <td>
                                      {c.split} ({c.suites.join(", ")})
                                    </td>
                                  </tr>
                                  <tr>
                                    <th>paraphrase_group</th>
                                    <td>{c.paraphrase_group}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                            <div>
                              <h4 className="detail-title">
                                Expected Canonical Arguments
                              </h4>
                              {argEntries.length === 0 ? (
                                <div className="panel-meta">
                                  No expected tool arguments (fail-closed /
                                  no-action).
                                </div>
                              ) : (
                                <table className="kv-table">
                                  <tbody>
                                    {argEntries.map(([k, v]) => (
                                      <tr key={k}>
                                        <th>{k}</th>
                                        <td>{formatCanonicalValue(v)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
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
      </div>
    </section>
  );
}
