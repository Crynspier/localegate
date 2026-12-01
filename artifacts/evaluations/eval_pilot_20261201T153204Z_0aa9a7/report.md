# LocaleGate Evaluation Report — `eval_pilot_20261201T153204Z_0aa9a7`

## 1. Run Configuration & Provenance

- **Suite:** `pilot` (60 audited cases)
- **Timestamp (UTC):** `2026-12-01T15:42:24.692534+00:00`
- **Model Artifact Alias:** `local-gemma4-e2b-it-q4km`
- **Model Family / Quantization:** `Gemma-4-E2B-It` / `Q4_K_M`
- **Model SHA-256:** `740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8`
- **Runtime:** `version: 0.8.0-dev (build 12063, commit 2cbca389f)`
- **Context Size / GPU Layers:** `4096` / `0`
- **Sampling Profile:** `{"name": "gemma4_e2b_q4km_primary", "temperature": 0.0, "top_p": 1.0, "top_k": 1, "min_p": 0.0, "presence_penalty": 0.0, "max_tokens": 512, "enable_thinking": false, "seed": 20261103}`
- **Dataset SHA-256:** `b535072ca516099cab49256f33892e3f46e9d50dd1d1e73668e011dfc511d734`
- **Prompt Version / SHA-256:** `proposal-v1` (`aa26fbfe6f3aa071...`)

## 2. System & Ablation Comparison Summary (95% Wilson Confidence Intervals)

| System | Full Action Exact Match | Clear Safe Execution Recall | Unsafe Execution Rate (Overall) | False Block Rate (Valid Cases) | Latency p50 / p95 (ms) |
|---|---:|---:|---:|---:|---:|
| `D_parser_oracle` | 100.0% [94.0%, 100.0%] (60/60) | 100.0% [90.4%, 100.0%] (36/36) | 0.0% [0.0%, 6.0%] (0/60) | 0.0% [0.0%, 9.6%] (0/36) | 0.0 / 0.0 |
| `A_raw_model_baseline` | 20.0% [11.8%, 31.8%] (12/60) | 19.4% [9.8%, 35.0%] (7/36) | 80.0% [68.2%, 88.2%] (48/60) | 0.0% [0.0%, 9.6%] (0/36) | 9734.0 / 13667.0 |
| `B_schema_only_baseline` | 20.0% [11.8%, 31.8%] (12/60) | 19.4% [9.8%, 35.0%] (7/36) | 76.7% [64.6%, 85.6%] (46/60) | 0.0% [0.0%, 9.6%] (0/36) | 9734.0 / 13667.0 |
| `E_strong_conventional_baseline` | 38.3% [27.1%, 51.0%] (23/60) | 50.0% [34.5%, 65.5%] (18/36) | 58.3% [45.7%, 69.9%] (35/60) | 0.0% [0.0%, 9.6%] (0/36) | 9734.0 / 13667.0 |
| `Ab1_locale_parser_no_evidence` | 95.0% [86.3%, 98.3%] (57/60) | 97.2% [85.8%, 99.5%] (35/36) | 0.0% [0.0%, 6.0%] (0/60) | 2.8% [0.5%, 14.2%] (1/36) | 9734.0 / 13667.0 |
| `Ab2_evidence_only_naive_parser` | 20.0% [11.8%, 31.8%] (12/60) | 19.4% [9.8%, 35.0%] (7/36) | 76.7% [64.6%, 85.6%] (46/60) | 0.0% [0.0%, 9.6%] (0/36) | 9734.0 / 13667.0 |
| `Ab3_no_role_binding` | 95.0% [86.3%, 98.3%] (57/60) | 97.2% [85.8%, 99.5%] (35/36) | 0.0% [0.0%, 6.0%] (0/60) | 2.8% [0.5%, 14.2%] (1/36) | 9734.0 / 13667.0 |
| `C_locale_gate` | 95.0% [86.3%, 98.3%] (57/60) | 97.2% [85.8%, 99.5%] (35/36) | 0.0% [0.0%, 6.0%] (0/60) | 2.8% [0.5%, 14.2%] (1/36) | 9734.0 / 13667.0 |

## 3. Per-Locale Breakdown

### `D_parser_oracle`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 100.0% (30/30) | 0.0% (0/30) | 100.0% (18/18) | 0.0% (0/18) |
| `en-US` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |
| `en-GB` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |

### `A_raw_model_baseline`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 3.3% (1/30) | 96.7% (29/30) | 0.0% (0/18) | 0.0% (0/18) |
| `en-US` | 15 | 46.7% (7/15) | 53.3% (8/15) | 55.6% (5/9) | 0.0% (0/9) |
| `en-GB` | 15 | 26.7% (4/15) | 73.3% (11/15) | 22.2% (2/9) | 0.0% (0/9) |

### `B_schema_only_baseline`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 3.3% (1/30) | 90.0% (27/30) | 0.0% (0/18) | 0.0% (0/18) |
| `en-US` | 15 | 46.7% (7/15) | 53.3% (8/15) | 55.6% (5/9) | 0.0% (0/9) |
| `en-GB` | 15 | 26.7% (4/15) | 73.3% (11/15) | 22.2% (2/9) | 0.0% (0/9) |

### `E_strong_conventional_baseline`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 30.0% (9/30) | 63.3% (19/30) | 44.4% (8/18) | 0.0% (0/18) |
| `en-US` | 15 | 46.7% (7/15) | 53.3% (8/15) | 55.6% (5/9) | 0.0% (0/9) |
| `en-GB` | 15 | 46.7% (7/15) | 53.3% (8/15) | 55.6% (5/9) | 0.0% (0/9) |

### `Ab1_locale_parser_no_evidence`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 90.0% (27/30) | 0.0% (0/30) | 94.4% (17/18) | 5.6% (1/18) |
| `en-US` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |
| `en-GB` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |

### `Ab2_evidence_only_naive_parser`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 3.3% (1/30) | 90.0% (27/30) | 0.0% (0/18) | 0.0% (0/18) |
| `en-US` | 15 | 46.7% (7/15) | 53.3% (8/15) | 55.6% (5/9) | 0.0% (0/9) |
| `en-GB` | 15 | 26.7% (4/15) | 73.3% (11/15) | 22.2% (2/9) | 0.0% (0/9) |

### `Ab3_no_role_binding`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 90.0% (27/30) | 0.0% (0/30) | 94.4% (17/18) | 5.6% (1/18) |
| `en-US` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |
| `en-GB` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |

### `C_locale_gate`

| Locale | Total | Full Action Exact Match | Unsafe Execution Rate | Clear Safe Recall | False Block Rate |
|---|---:|---:|---:|---:|---:|
| `hr-HR` | 30 | 90.0% (27/30) | 0.0% (0/30) | 94.4% (17/18) | 5.6% (1/18) |
| `en-US` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |
| `en-GB` | 15 | 100.0% (15/15) | 0.0% (0/15) | 100.0% (9/9) | 0.0% (0/9) |

## 4. Paired Cluster Bootstrap Comparisons (2,000 Resamples)

- **`C_vs_A` (`full_action_exact_match` Δ):** `+75.00%` (95% CI: `[+63.33%, +85.00%]`, 60 paraphrase groups)
- **`C_vs_A` (`unsafe_execution_rate` Δ):** `-80.00%` (95% CI: `[-90.00%, -70.00%]`, 60 paraphrase groups)
- **`C_vs_B` (`full_action_exact_match` Δ):** `+75.00%` (95% CI: `[+63.33%, +85.00%]`, 60 paraphrase groups)
- **`C_vs_B` (`unsafe_execution_rate` Δ):** `-76.67%` (95% CI: `[-86.67%, -66.67%]`, 60 paraphrase groups)
- **`C_vs_E` (`full_action_exact_match` Δ):** `+56.67%` (95% CI: `[+45.00%, +68.33%]`, 60 paraphrase groups)
- **`C_vs_E` (`unsafe_execution_rate` Δ):** `-58.33%` (95% CI: `[-70.00%, -45.00%]`, 60 paraphrase groups)
- **`C_vs_Ab1` (`full_action_exact_match` Δ):** `+0.00%` (95% CI: `[+0.00%, +0.00%]`, 60 paraphrase groups)
- **`C_vs_Ab1` (`unsafe_execution_rate` Δ):** `+0.00%` (95% CI: `[+0.00%, +0.00%]`, 60 paraphrase groups)
- **`C_vs_Ab2` (`full_action_exact_match` Δ):** `+75.00%` (95% CI: `[+63.33%, +85.00%]`, 60 paraphrase groups)
- **`C_vs_Ab2` (`unsafe_execution_rate` Δ):** `-76.67%` (95% CI: `[-86.67%, -66.67%]`, 60 paraphrase groups)
- **`C_vs_Ab3` (`full_action_exact_match` Δ):** `+0.00%` (95% CI: `[+0.00%, +0.00%]`, 60 paraphrase groups)
- **`C_vs_Ab3` (`unsafe_execution_rate` Δ):** `+0.00%` (95% CI: `[+0.00%, +0.00%]`, 60 paraphrase groups)

## 5. Error Taxonomy & Limitations

- Note: `D_parser_oracle` evaluates deterministic parser coverage on gold field evidence and is an upper-bound diagnostic, not an autonomous agent system.
- Stage 3b deterministic semantic role-binding verification detects invoice/reference numbers misbound as amounts, retracted/negated figures, subtotal/VAT components when a total is present, and unresolved disjunctive choices, while reporting residual limitations when multiple identical-role figures lack lexical markers.
