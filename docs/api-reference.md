# Local HTTP API Reference (`v1`)

The FastAPI service (`locale_gate.api.app:create_app`) binds exclusively to loopback (`127.0.0.1` or `::1`), enforces a loopback `Host` header allowlist, rejects cross-origin browser `POST` requests (allowing loopback origins on ports `5173`, `8765`, and the configured `LOCALE_GATE_APP_PORT`), and caps request bodies at `max_request_body_bytes` (default `65,536` bytes; HTTP `413` on overflow, HTTP `400` on invalid `Content-Length`).

## Endpoints

### `GET /health` & `GET /api/v1/health`
Returns service status (`"ok"`), project version (`"0.1.2"`), default `locale` / `timezone`, nested `database` object (`reachable`, `schema_version`, live `audit_chain_intact`), `model_server` health status (`reachable`, `status`, `model_alias`), and discovered `local_models`. (Simulated record counts are returned by `GET /api/v1/simulated-state`.)

### `GET /api/v1/config`
Returns sanitized runtime configuration (`app` and `model` settings without local secret/path leakage).

### `POST /api/v1/requests`
Evaluates a natural-language user request (via the live local model adapter or an explicit `untrusted_proposal` JSON object) through the 6-stage deterministic LocaleGate pipeline.
- **Request Body:**
  ```json
  {
    "text": "Evidentiraj trošak od 1.234,56 € od 03.11.2026. i predaj ga na odobrenje.",
    "locale": "hr-HR",
    "timezone": "Europe/Zagreb",
    "reference_datetime": "2026-11-03T12:00:00+01:00",
    "require_confirmation": true,
    "dry_run": false,
    "untrusted_proposal": null
  }
  ```
- **Security Enforcement:**
  - When `require_confirmation_for_writes` is enabled in server configuration (default `true`), passing `"require_confirmation": false` returns HTTP `403`.
  - Oversized or overly nested `untrusted_proposal` payloads fail Stage 1 bounds validation with HTTP `422`.
- **Response (`200 OK`):** Discriminated union `GateResult` (`AWAITING_CONFIRMATION`, `NEEDS_CLARIFICATION`, `BLOCKED`, `NO_ACTION`, `EXECUTED`, or `MODEL_ERROR`) containing `request_id`, `proposal_id`, `audit_correlation_id`, `reason_code`, `field_diagnostics`, `canonical_arguments`, `action_digest`, and (on `AWAITING_CONFIRMATION`) the single-use bearer `confirmation_token`.

### `GET /api/v1/requests` & `GET /api/v1/requests/{identifier}`
Lists recent evaluated requests (with `confirmation_token_sha256` and `consumed_token_sha256` stripped) or retrieves a specific request by `request_id` or `proposal_id`.

### `POST /api/v1/requests/{identifier}/confirm`
Confirms a pending `AWAITING_CONFIRMATION` proposal once and commits the simulated record (`submit_expense` with `business_approval_status: "pending_manager_approval"` or `schedule_event`) inside an atomic SQLite `BEGIN IMMEDIATE` transaction.
- **Request Body (both fields required):**
  ```json
  {
    "action_digest": "sha256:...",
    "confirmation_token": "lgc_..."
  }
  ```
- **Responses:** Returns `ExecutedGateResult`. Authenticated replays with the original valid token and digest return `idempotent_replay: true` with zero duplicate commits. Missing/invalid/expired tokens or mismatched digests return HTTP `400` or `409`.

### `POST /api/v1/requests/{identifier}/reject`
Marks a pending `AWAITING_CONFIRMATION` proposal as `rejected` (`CONFIRMATION_REJECTED`) so it can never be executed. Returns HTTP `409` if the proposal is not awaiting confirmation (or already confirmed), and HTTP `404` if the identifier is unknown.

### `GET /api/v1/simulated-state`
Returns schema version, live `audit_chain_intact` status, bounded committed simulated `expenses`, committed `events`, `pending_confirmations` (optional `limit` query param, default `200`, max `1000`), and exact record `counts`.

### `GET /api/v1/audit/verify`
Verifies the SQLite SHA-256 audit hash chain and returns `{"intact": true|false, "verified_events": <int>}`.

### `POST /api/v1/reset`
Resets all simulated SQLite tables. Requires explicit `{"confirm_reset": true}` (otherwise HTTP `422`).

### `GET /api/v1/dataset/cases`
Lists curated benchmark cases with validated query parameters `suite` (`smoke`, `pilot`, `dev`, `test`, `full`, `adversarial`, `adversarial-v2`; invalid values return HTTP `422`), `locale`, `offset`, and `limit`. Returns `{total, offset, limit, items}`.

### `GET /api/v1/evaluations` & `GET /api/v1/evaluations/{run_id}`
Lists recorded evaluation runs from `artifacts/evaluations/` or retrieves a specific run's `run.json` and `metrics.json`.

### `POST /api/v1/evaluations`
Starts a synchronous evaluation run (`suite`: `smoke`, `pilot`, `dev`, `test`, `full`, `adversarial`, or `adversarial-v2`; `model`: `oracle-only` or a configured model selector). Protected by a non-reentrant lock; concurrent requests while an evaluation is already running return HTTP `409 Conflict`.

### `GET /api/v1/evaluations/{run_id}/artifacts` & `GET /api/v1/evaluations/{run_id}/artifacts/{filename}`
Lists downloadable files (`run.json`, `metrics.json`, `report.md`, `per_case.jsonl`, `reproducibility_manifest.json`, etc.) for an evaluation run or downloads a single allowlisted artifact file (path traversal segments are rejected with HTTP `400`; non-allowlisted filenames return HTTP `403`).
