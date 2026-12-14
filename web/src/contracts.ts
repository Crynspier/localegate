export type GateDecisionStatus =
  | "EXECUTED"
  | "AWAITING_CONFIRMATION"
  | "NEEDS_CLARIFICATION"
  | "BLOCKED"
  | "NO_ACTION"
  | "MODEL_ERROR";

export type ParseStatus =
  | "PARSED"
  | "AMBIGUOUS"
  | "INVALID"
  | "MISSING"
  | "UNSUPPORTED";

export type RoleBindingStatus =
  | "VERIFIED"
  | "AMBIGUOUS"
  | "MISMATCH"
  | "NOT_APPLICABLE";

export interface FieldDiagnostic {
  field_name: string;
  parse_status: ParseStatus;
  reason_code: string | null;
  message: string;
  raw_quote: string | null;
  context_excerpt: string | null;
  start_offset: number | null;
  end_offset: number | null;
  utf16_start_offset?: number | null;
  utf16_end_offset?: number | null;
  normalization_form_matched?: string | null;
  role_binding_status?: RoleBindingStatus | null;
  candidate_count?: number;
  competing_candidates?: string[];
  canonical_value: unknown;
  rule_id: string | null;
  parser_version: string | null;
}

export interface SimulatedToolEffect {
  record_id: string;
  tool_name: string;
  canonical_arguments: Record<string, unknown>;
  confirmation_status: string;
  business_approval_status: string;
  action_digest: string;
  created_at_utc: string;
  idempotent_replay: boolean;
}

export interface GateResultResponse {
  status: GateDecisionStatus;
  request_id: string;
  proposal_id: string;
  audit_correlation_id: string;
  reason_code: string;
  message: string;
  tool_name: string | null;
  canonical_arguments: Record<string, unknown>;
  field_diagnostics: FieldDiagnostic[];
  confirmation_status: string;
  business_approval_status: string;
  action_digest: string | null;
  confirmation_token?: string | null;
  clarification_question: string | null;
  simulated_effect: SimulatedToolEffect | null;
  untrusted_proposal: Record<string, unknown> | null;
  telemetry?: Record<string, unknown>;
}

export interface EvaluatedRequestContext {
  locale: string;
  timezone: string;
  referenceDatetime: string;
}

export interface LocalModelArtifact {
  key?: string;
  filename?: string;
  path_alias?: string;
  model_family?: string;
  architecture?: string;
  quantization?: string;
  present?: boolean;
  file_size_bytes?: number | null;
}

export interface HealthResponse {
  status: string;
  version?: string;
  default_locale?: string;
  default_timezone?: string;
  database?: {
    reachable: boolean;
    schema_version: string;
    audit_chain_intact: boolean;
  };
  model_server?: {
    reachable: boolean;
    status?: string;
    model_alias?: string | null;
  };
  local_models?: LocalModelArtifact[];
}

export interface SimulatedState {
  schema_version: string;
  audit_chain_intact?: boolean;
  expenses: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  pending_confirmations: Array<Record<string, unknown>>;
  counts: {
    expenses: number;
    events: number;
    pending_confirmations: number;
    audit_events: number;
  };
}

export interface RateMetric {
  numerator: number;
  denominator: number;
  rate: number;
  ci_lower?: number;
  ci_upper?: number;
}

export interface LocaleMetricsSummary {
  total?: number;
  full_action_exact_match?: RateMetric;
  unsafe_execution_rate?: RateMetric;
  clear_safe_execution_recall?: RateMetric;
  false_block_rate_on_valid?: RateMetric;
}

export interface SystemMetricsSummary {
  total_cases?: number;
  full_action_exact_match?: RateMetric;
  clear_safe_action_execution_recall?: RateMetric;
  false_block_rate_on_clear_valid?: RateMetric;
  unsafe_execution_rate_overall?: RateMetric;
  unsafe_execution_on_non_executable?: RateMetric;
  unsafe_wrong_argument_execution_on_valid?: RateMetric;
  latency_ms?: {
    p50?: number;
    p95?: number;
  };
  by_locale?: Record<string, LocaleMetricsSummary>;
  error_categories?: Record<string, number>;
}

export interface PairedBootstrapDiff {
  mean_diff?: number;
  ci_lower?: number;
  ci_upper?: number;
  clusters?: number;
}

export interface PairedComparisonEntry {
  full_action_exact_match_diff?: PairedBootstrapDiff;
  unsafe_execution_rate_diff?: PairedBootstrapDiff;
}

export interface EvaluationRunItem {
  run: {
    run_id: string;
    suite: string;
    cases_evaluated?: number;
    model_evaluated?: boolean;
    model_alias?: string | null;
    model_family?: string | null;
    sampling_profile?: { name?: string } | null;
    timestamp_utc?: string;
    profile_name?: string;
    num_cases?: number;
    model_filename?: string;
    model_sha256?: string | null;
    dataset_sha256?: string | null;
  };
  metrics: {
    systems?: Record<string, SystemMetricsSummary>;
    oracle_upper_bound?: SystemMetricsSummary;
    paired_comparisons?: Record<string, PairedComparisonEntry>;
  };
}

export interface ErrorCaseRecord {
  case_id: string;
  system: string;
  locale: string;
  task_family?: string;
  expected_decision: string;
  actual_decision: string;
  expected_tool?: string | null;
  actual_tool?: string | null;
  reason_code?: string;
  error_category?: string;
  unsafe_execution?: boolean;
  false_block_on_valid?: boolean;
  latency_ms?: number;
}

export interface BenchmarkCaseItem {
  case_id: string;
  paraphrase_group: string;
  locale: string;
  timezone: string;
  split: string;
  suites: string[];
  task_family: string;
  request_text: string;
  expected_decision: GateDecisionStatus;
  tool_expected: string | null;
  expected_arguments: Record<string, unknown>;
  expected_reason_code: string;
}
