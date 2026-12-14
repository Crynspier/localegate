import React from "react";
import { PRESET_EXAMPLES, type PresetExample } from "../presets";

interface TryRequestTabProps {
  text: string;
  locale: string;
  timezone: string;
  referenceDatetime: string;
  proposalOverrideText: string;
  useLiveModel: boolean;
  isSubmitting: boolean;
  onTextChange: (value: string) => void;
  onLocaleChange: (value: string) => void;
  onTimezoneChange: (value: string) => void;
  onReferenceDatetimeChange: (value: string) => void;
  onProposalOverrideChange: (value: string) => void;
  onUseLiveModelChange: (value: boolean) => void;
  onSelectPreset: (preset: PresetExample) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function TryRequestTab({
  text,
  locale,
  timezone,
  referenceDatetime,
  proposalOverrideText,
  useLiveModel,
  isSubmitting,
  onTextChange,
  onLocaleChange,
  onTimezoneChange,
  onReferenceDatetimeChange,
  onProposalOverrideChange,
  onUseLiveModelChange,
  onSelectPreset,
  onSubmit,
}: TryRequestTabProps): React.ReactElement {
  return (
    <section
      id="panel-try"
      role="tabpanel"
      aria-labelledby="tab-try"
      className="panel"
    >
      <div className="panel-header">
        <h2>Submit Request to LocaleGate</h2>
        <span className="panel-meta">
          {useLiveModel ? "mode: live llama.cpp" : "mode: direct proposal JSON"}
        </span>
      </div>

      <div className="panel-body">
        <div className="preset-strip" aria-label="Verification test vectors">
          {PRESET_EXAMPLES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn-secondary"
              onClick={() => onSelectPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit}>
          <div className="form-row">
            <div className="form-field">
              <label htmlFor="locale-select">Trusted Locale</label>
              <select
                id="locale-select"
                value={locale}
                onChange={(e) => onLocaleChange(e.target.value)}
              >
                <option value="hr-HR">hr-HR (Croatian)</option>
                <option value="en-US">en-US (US English)</option>
                <option value="en-GB">en-GB (UK English)</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="tz-select">Trusted IANA Timezone</label>
              <select
                id="tz-select"
                value={timezone}
                onChange={(e) => onTimezoneChange(e.target.value)}
              >
                <option value="Europe/Zagreb">Europe/Zagreb</option>
                <option value="Europe/London">Europe/London</option>
                <option value="America/New_York">America/New_York</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="ref-dt-input">Reference Datetime (ISO)</label>
              <input
                id="ref-dt-input"
                type="text"
                value={referenceDatetime}
                onChange={(e) => onReferenceDatetimeChange(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: "0.75rem" }}>
            <label htmlFor="user-text-input">User Request Text</label>
            <textarea
              id="user-text-input"
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
            />
          </div>

          <div style={{ marginBottom: "0.75rem" }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={useLiveModel}
                onChange={(e) => onUseLiveModelChange(e.target.checked)}
              />
              Query Live Local llama.cpp Server (otherwise evaluate untrusted
              proposal JSON below)
            </label>
          </div>

          {!useLiveModel && (
            <div className="form-field" style={{ marginBottom: "0.85rem" }}>
              <label htmlFor="proposal-json-input">
                Untrusted Model ActionProposal JSON
              </label>
              <textarea
                id="proposal-json-input"
                value={proposalOverrideText}
                onChange={(e) => onProposalOverrideChange(e.target.value)}
                style={{ minHeight: "150px" }}
              />
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={isSubmitting}>
            {isSubmitting ? "Evaluating..." : "Evaluate Through LocaleGate"}
          </button>
        </form>
      </div>
    </section>
  );
}
