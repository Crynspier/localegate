import React from "react";
import type { BenchmarkCaseItem } from "../contracts";

interface DatasetBrowserTabProps {
  datasetCases: BenchmarkCaseItem[];
  datasetTotal: number;
  datasetOffset: number;
  datasetPageSize: number;
  datasetLocaleFilter: string;
  datasetSuiteFilter: string;
  onSuiteChange: (suite: string) => void;
  onLocaleChange: (locale: string) => void;
  onPageChange: (nextOffset: number) => void;
}

export function DatasetBrowserTab({
  datasetCases,
  datasetTotal,
  datasetOffset,
  datasetPageSize,
  datasetLocaleFilter,
  datasetSuiteFilter,
  onSuiteChange,
  onLocaleChange,
  onPageChange,
}: DatasetBrowserTabProps): React.ReactElement {
  const pageStart = datasetTotal === 0 ? 0 : datasetOffset + 1;
  const pageEnd = Math.min(datasetOffset + datasetCases.length, datasetTotal);

  return (
    <section
      id="panel-dataset"
      role="tabpanel"
      aria-labelledby="tab-dataset"
      className="card"
    >
      <h2>Curated Benchmark &amp; Adversarial Datasets</h2>
      <div className="form-row">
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
      </div>
      <div className="pagination-bar">
        <span>
          Showing {pageStart}–{pageEnd} of {datasetTotal} matching cases.
        </span>
        <div style={{ display: "flex", gap: "0.5rem" }}>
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
              <th>Case ID</th>
              <th>Locale</th>
              <th>Task Family</th>
              <th>Request Text</th>
              <th>Expected Decision</th>
              <th>Reason Code</th>
            </tr>
          </thead>
          <tbody>
            {datasetCases.map((c) => (
              <tr key={c.case_id}>
                <td>
                  <code>{c.case_id}</code>
                </td>
                <td>
                  <code>{c.locale}</code>
                </td>
                <td>{c.task_family}</td>
                <td>{c.request_text}</td>
                <td>
                  <span className={`badge badge-${c.expected_decision}`}>
                    {c.expected_decision}
                  </span>
                </td>
                <td>
                  <code>{c.expected_reason_code}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
