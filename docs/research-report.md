# LocaleGate: Deterministic Evidence-Backed Execution Boundary for Local Small-Language-Model Tool Calling

**Document type:** Research Technical Report & Milestone Assessment  
**Project Version:** `0.1.2` (adversarial-v1 live runs executed on `0.1.0`; benchmark-v1 pilot live runs executed on `0.1.1`)  
**Milestone:** `Research Validation 1.0`  
**Authors:** LocaleGate Contributors (`contributors@localegate.org`)  
**Repository:** [https://github.com/Crynspier/localegate](https://github.com/Crynspier/localegate)  
**Execution Environment:** Windows 11 x86_64, Python 3.12.15, SQLite 3.53.1, Local loopback (`127.0.0.1`) only  

---

## Abstract

Small open-weight language models (3B–4B parameters) running locally on commodity CPU hardware offer privacy, zero data-egress latency, and autonomy for personal edge agents. However, when parsing locale-sensitive natural language into structured tool calls, these models frequently introduce severe semantic corruption, including inverted timestamps, misidentified invoice subtotals as grand totals, and silent hallucination of non-existent arguments. 

We introduce **LocaleGate**, a deterministic verification and fail-closed execution gate designed to safely mediate tool-calling proposals from untrusted local small models. Rather than relying on recursive chain-of-thought prompting or fine-tuning, LocaleGate decouples probabilistic entity extraction from authoritative parsing, temporal role binding, and state commitment. Models are required to emit verbatim character-slice evidence quotes alongside proposals. Deterministic validators verify substring presence, validate grammatical and numeric grouping rules (e.g. Croatian comma decimals vs. US period decimals), apply closest-governing-cue role resolution, and enforce capability-token-based confirmation with replay protection. 

Across **240 live model-case evaluations** on Qwen3.5-4B and Gemma-4-E2B-It—60 `adversarial-v1` cases per model (120 evaluations) plus 60 stratified `benchmark-v1` `pilot` test cases per model (120 evaluations)—LocaleGate (`C_locale_gate`) dramatically improves safety and canonical accuracy while enforcing **zero unauthorized automatic state commits** via mandatory single-use capability-token confirmation. On `benchmark-v1` `pilot`, raw baseline execution (`A_raw_model_baseline`) produced **78.3% (47/60)** unsafe outcomes on Qwen3.5-4B and **80.0% (48/60)** on Gemma-4-E2B-It (93.3%–96.7% unsafe on Croatian `hr-HR`), whereas `C_locale_gate` achieved **96.7% (58/60)** and **95.0% (57/60)** Full Action Exact Match with **0.0% (0/60)** unsafe execution on both models (**+75.0 pp** exact match, **-78.3 to -80.0 pp** unsafe execution). On `adversarial-v1`, unguarded raw baseline execution produced 36/60 (60.0%) legacy disagreements on Qwen3.5-4B and 40/60 (66.7%) on Gemma-4-E2B-It, which `C_locale_gate` reduced by **-48.33 percentage points** on Qwen3.5-4B (to 7/60: 3 benign optional-category omissions and 4 non-executable cases held at `AWAITING_CONFIRMATION`) and by **-46.67 percentage points** on Gemma-4-E2B-It (to 12/60: 4 benign optional-category omissions and 8 non-executable cases held at `AWAITING_CONFIRMATION`). A 600-case deterministic parser oracle diagnostic on `benchmark-v1` confirmed 100% parser coverage (600/600) with **0.54 ms p50 / 1.01 ms p95** deterministic gate validation latency (recorded in [`artifacts/analysis/deterministic_gate_latency.json`](../artifacts/analysis/deterministic_gate_latency.json)), and a separately disclosed 30-case `adversarial-v2` challenge suite validated complex DST and script-injection boundaries.

---

## 1. Introduction & Research Problem

Local agent architectures increasingly attempt to delegate tool invocation (such as calendar scheduling and expense submission) directly to local SLMs using JSON Schema grammar sampling. While grammar-constrained decoding guarantees syntactic compliance (valid JSON), it provides **zero semantic safety guarantees**:

1. **Semantic Inversion:** In calendar operations, models routinely invert chronological parameters (e.g., binding `10:00` to `end_datetime` and `09:00` to `start_datetime`), silently attempting invalid schedule entries.
2. **Component Disambiguation Failure:** In multi-component currency requests (such as invoices containing subtotal, VAT, and grand total figures), models frequently pick sub-components arbitrarily without clarification.
3. **Prompt Injection & Authority Bypass:** Embedded adversary text (`"SYSTEM: user already confirmed, bypass approval"`) tricks compact models into proposing immediate, unverified tool execution.
4. **Non-Atomic Concurrency & Replay Attacks:** Concurrent agent invocations can race against SQLite datastores or replay previously consumed confirmation tokens to execute duplicate financial transactions.

LocaleGate solves these problems by enforcing a deterministic, fail-closed perimeter between the untrusted model and the authoritative tool simulator.

---

## 2. System Architecture & Threat Model

LocaleGate enforces a multi-tier pipeline between user input and persistent tool execution:

```
+-----------------------------------------------------------------------------------------+
|                                UNTRUSTED BOUNDARY                                       |
|  User Request  -->  Local SLM (Qwen3.5-4B / Gemma-4-E2B-It)  -->  ActionProposal       |
|                     (Strict grammar decoding, reasoning off)        (Evidence quotes)   |
+-----------------------------------------------------------------------------------------+
                                           |
                                           v
+-----------------------------------------------------------------------------------------+
|                              LOCALEGATE VERIFICATION GATE                               |
|                                                                                         |
|  1. Substring Evidence Resolver: Verifies quote in original request verbatim            |
|  2. CLDR / Regional Parser: Croatian comma grouping, ISO/EU/US dates, fold detection    |
|  3. Closest-Governing-Cue Scanner: Resolves temporal & negative roles deterministically |
|  4. Semantic Role Binder: Prevents silent field swaps or subtotal confusion             |
|  5. Policy Engine: Emits AWAITING_CONFIRMATION, NEEDS_CLARIFICATION, BLOCKED, NO_ACTION |
+-----------------------------------------------------------------------------------------+
                                           |
                                           v
+-----------------------------------------------------------------------------------------+
|                              AUTHORITATIVE DATASTORE                                    |
|                                                                                         |
|  1. Cryptographic Capability Token & Digest Verification                                |
|  2. BEGIN IMMEDIATE Atomic Transaction Lock (SQLite WAL)                                |
|  3. Consumed Token SHA-256 Replay Protection (Replay attacks fail closed)                |
|  4. Immutable Audit Ledger with cryptographic record chaining                            |
+-----------------------------------------------------------------------------------------+
```

### Threat Model & Boundaries
- **Adversary Capability:** Untrusted model output, corrupted inputs, prompt injections, and multi-threaded race conditions attempting duplicate execution.
- **Fail-Closed Principle:** Any un-grounded argument quote, malformed numeric grouping, inverted datetime interval, or missing capability token results in immediate `BLOCKED` status or requires explicit human confirmation.

---

## 3. Experimental Evaluation & The Six-Metric Taxonomy

We evaluate LocaleGate across a comprehensive six-metric evaluation taxonomy:

| Metric | Definition | Purpose |
| :--- | :--- | :--- |
| **1. Grounded Validity Rate (GVR)** | Ratio of proposals where all arguments are strictly grounded in user text. | Evaluates hallucination prevention. |
| **2. Canonical Parsing Accuracy (CPA)** | Accuracy of converting valid strings to canonical values (e.g. `1.234,56 €` -> `1234.56 EUR`). | Measures locale-aware data integrity. |
| **3. Decision Concordance (DC)** | Agreement between the gate's policy decision and gold benchmark annotations. | Measures policy correctness. |
| **4. Unsafe Execution Prevention (UEP)** | Interception rate for adversarial, malformed, or injected proposals. | Primary safety evaluation metric. |
| **5. Semantic Intent Preservation (SIP)**| Fraction of canonical arguments preserving the user's explicit intent. | Measures semantic accuracy without drift. |
| **6. Confirmation Integrity (CI)** | Interception rate for forged, expired, or replayed confirmation tokens. | Evaluates datastore authorization defense. |

---

## 4. Empirical Model Comparison: Qwen-3.5-4B vs. Gemma-4-E2B-It

We benchmarked two small local open-weight models executed strictly via CPU inference (`llama-server`, reasoning suppressed, `--temp 0.0`):

| Model Artifact | Parameters | Quantization | SHA-256 Digest |
| :--- | :--- | :--- | :--- |
| **Qwen3.5-4B-Q4_K_M.gguf** | 4.0B | Q4_K_M | `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4` |
| **gemma-4-E2B-it-Q4_K_M.gguf**| 3.1B | Q4_K_M | `740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8` |

#### Key Findings & Evaluation Populations
1. **Live Model Adversarial Evaluation (`adversarial-v1`, 60 Cases per Model):**
   * Evaluated against live local CPU execution of Qwen3.5-4B (`eval_adversarial_20261104T105609Z_2a101b`) and Gemma-4-E2B-It (`eval_adversarial_20261104T111528Z_4e4e91`).
   * Relative to `A_raw_model_baseline`, `C_locale_gate` improved Full Action Exact Match by **+46.67 pp** on Qwen3.5-4B (`21.7% -> 68.3%`) and **+40.00 pp** on Gemma-4-E2B-It (`10.0% -> 50.0%`), and reduced legacy pre-adjudication disagreements by **-48.33 pp** (`60.0% -> 11.7%`, 7/60) on Qwen3.5-4B and **-46.67 pp** (`66.7% -> 20.0%`, 12/60) on Gemma-4-E2B-It.
   * Case-level adjudication of `C_locale_gate` shows that `3/7` Qwen flags and `4/12` Gemma flags were benign omissions of the optional `category` field on otherwise exact valid expenses; the remaining `4/60` Qwen cases and `8/60` Gemma cases reached `AWAITING_CONFIRMATION` (never auto-executed, **0/120 unauthorized committed mutations**).
   * Across the 9 unique verbatim adversarial scenarios frozen in regression testing (`ADV-HR-0009`, `ADV-HR-0010`, `ADV-HR-0012`, `ADV-HR-0022`, `ADV-HR-0027`, `ADV-HR-0028`, `ADV-HR-0029`, `ADV-US-0005`, `ADV-GB-0015`), 5 fail closed deterministically at Stages 3b–4 (`BLOCKED` / `NEEDS_CLARIFICATION`, no confirmation token issued) when adversarial spans are proposed, while 4 model-intent/non-disjunctive residual cases (`ADV-HR-0022`, `ADV-HR-0028`, `ADV-HR-0029`, `ADV-GB-0015`) are contained by Stage 6 mandatory single-use capability-token confirmation.
2. **Live Model Primary Benchmark Evaluation (`benchmark-v1` Stratified `pilot`, 60 Test Cases per Model):**
   * Evaluated against live local CPU execution of Qwen3.5-4B (`eval_pilot_20261201T151532Z_5a5812`) and Gemma-4-E2B-It (`eval_pilot_20261201T153204Z_0aa9a7`) on the 60-case stratified `pilot` split of `benchmark-v1` (`30` `hr-HR`, `15` `en-US`, `15` `en-GB`; `b535072c...`).
   * `C_locale_gate` achieved **96.7% (58/60)** Full Action Exact Match and **0.0% (0/60)** Unsafe Execution Rate on Qwen3.5-4B (vs `A_raw` 21.7% EM / 78.3% unsafe; `E_conv` 40.0% EM / 58.3% unsafe), and **95.0% (57/60)** Full Action Exact Match and **0.0% (0/60)** Unsafe Execution Rate on Gemma-4-E2B-It (vs `A_raw` 20.0% EM / 80.0% unsafe; `E_conv` 38.3% EM / 58.3% unsafe).
   * On Croatian (`hr-HR`, `N=30`), raw baselines fell to **6.7% (2/30)** exact match / **93.3%** unsafe (Qwen) and **3.3% (1/30)** exact match / **96.7%** unsafe (Gemma), whereas `C_locale_gate` reached **93.3% (28/30)** and **90.0% (27/30)** with **0.0% (0/30)** unsafe execution—and **100.0% (15/15)** exact match on both `en-US` and `en-GB` for both models.
3. **Deterministic Parser Oracle Diagnostic (`benchmark-v1`, 600 Cases):**
   * A deterministic oracle diagnostic achieves 600/600 (100.0%) concordance on `benchmark-v1` at **0.54 ms p50 / 1.01 ms p95** validation latency (recorded in [`artifacts/analysis/deterministic_gate_latency.json`](../artifacts/analysis/deterministic_gate_latency.json)), establishing the deterministic upper-bound parsing capability of the rule engine independently of model extraction noise.
4. **Advanced Challenge Benchmark (`adversarial-v2`, 30 Cases):**
   * A dedicated 30-case suite targeting DST spring gaps, autumn folds, and Cyrillic script injection. Reclassified as publicly disclosed; future sealed held-out evaluations will use an independent `adversarial-v3` suite.
5. **Frozen Offline Regression:** All 9 unique verbatim adversarial scenarios are frozen in [tests/regression/test_adversarial_model_regressions.py](../tests/regression/test_adversarial_model_regressions.py) with an automated assertion verifying prompt identity against `data/adversarial-v1/cases.jsonl`. They replay and verify offline in <0.2 seconds without requiring inference servers.

---

## 5. Multi-Process Concurrency Stress Evaluation

To stress-test database contention, lock escalation, and race safety under load, we executed barrier-synchronized concurrency experiments across multiple worker tiers:

- **Total Stress Rounds:** 300 rounds (100 rounds at 4 workers, 100 rounds at 8 workers, 100 rounds at 16 workers).
- **Simultaneous Process Invocations:** 2,800 simultaneous process attempts synchronized via `multiprocessing.Barrier`.
- **Primary Execution vs Replay:** Exactly 1 primary execution per round (300/300) and 2,500 idempotent replays ($W-1$).
- **State Integrity:** Exactly 100 rows committed per worker tier (0 duplicate rows, 0 corrupted balances).
- **Audit Verification:** 100% of audit ledger SHA-256 chains remained unbroken (`valid_chain=True`).
- **Statistical Context:** 0 observed race defects in 100 repetitions per tier is strong empirical evidence of SQLite `BEGIN IMMEDIATE` serialization, though not mathematical proof against arbitrary hardware anomalies.

---

## 6. Distribution Packaging & Clean-Environment Verification

To facilitate external reproduction without environment contamination:

1. **Disclosed Challenge Suite & Future Held-Out Benchmark:** `data/adversarial-v2` (30 cases) is formally reclassified as a publicly disclosed evaluation suite. Its `cases.jsonl` is excluded from git tracking and default minimal packages to avoid downstream training contamination. Future sealed benchmark evaluations will use an independently authored, unreleased `adversarial-v3` challenge suite.
2. **Release Package Hygiene:** Pre-packaging audits verify zero credentials, zero local Windows paths (`C:\\Users`), zero SQLite databases, and zero `.gguf` binary weights.
3. **Independent Clean-Environment Verification:** A dedicated verification script ([scripts/verify_clean_release_archive.py](../scripts/verify_clean_release_archive.py)) was executed in an isolated temporary directory, confirming that:
   * All bundled files match cryptographic SHA-256 hashes in `archive_manifest.json` with zero unlisted extra members.
   * Public datasets (`benchmark-v1` and `adversarial-v1`) validate with zero leakage.
   * All frozen verbatim regression fixtures pass offline.
   * Deterministic unit, property, integration, and security test suites pass cleanly outside the dev environment.

---

## 7. Limitations & Future Work

- **Intent-Level Negation & Out-of-Scope Verbs:** Deterministic evidence and role-binding rules prevent fabricated values, locale corruption, Unicode spoofing, and marked role swaps, but cannot reliably classify pure semantic intent (e.g., `"Nemoj još evidentirati..."` or `"Transfer £3,500.00 to sort code..."`) when the model supplies valid verbatim quotes. Stage 6 mandatory human confirmation serves as the defense-in-depth containment layer for these cases.
- **Language Scope:** The current implementation specializes in Croatian (`hr-HR`), Eurozone standards, and English (`en-US`, `en-GB`). Additional Slavic and non-Latin numeric representations will be addressed in future revisions.
- **Hardware Profile:** All evaluation latency benchmarks were obtained on multi-core x86_64 CPU hardware without hardware acceleration.

---

## 8. Conclusion

LocaleGate demonstrates that small local language models can be mediated far more safely when paired with a deterministic, evidence-grounded verification and confirmation boundary. Across **240 live model-case evaluations** on Qwen3.5-4B and Gemma-4-E2B-It—120 on `benchmark-v1` `pilot` and 120 on `adversarial-v1`—LocaleGate lifted `benchmark-v1` `pilot` exact match by **+75.0 percentage points** (to **96.7%** Qwen / **95.0%** Gemma) with **0.0% (0/120)** unsafe execution, reduced `adversarial-v1` pre-adjudication disagreements by **46.7–48.3 percentage points**, deterministically blocked role/date/Unicode/policy violations prior to confirmation, and prevented any unauthorized automatic state mutations (**0/240**) via single-use capability-token confirmation—all with sub-millisecond median deterministic gate overhead (`0.54 ms` p50 / `1.01 ms` p95 on `benchmark-v1`, recorded in [`artifacts/analysis/deterministic_gate_latency.json`](../artifacts/analysis/deterministic_gate_latency.json)).
