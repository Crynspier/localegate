# Dataset Cards (`benchmark-v1` & `adversarial-v1`)

See also [`data/benchmark-v1/data-card.md`](../data/benchmark-v1/data-card.md), [`data/benchmark-v1/manifest.json`](../data/benchmark-v1/manifest.json), and [`data/adversarial-v1/manifest.json`](../data/adversarial-v1/manifest.json).

---

## 1. Primary Benchmark Dataset (`benchmark-v1`)

- **Dataset Version:** `1.1.0`
- **File:** `data/benchmark-v1/cases.jsonl`
- **SHA-256 Digest:** `b535072ca516099cab49256f33892e3f46e9d50dd1d1e73668e011dfc511d734`
- **Total Audited Cases:** `600`
- **Paraphrase Groups:** `182` (enforced zero paraphrase-group leakage between `dev` and `test` splits)
- **Splits:**
  - `dev`: `120` cases (36 paraphrase groups)
  - `test`: `480` held-out cases (146 paraphrase groups)
  - `smoke`: `12` cases (stratified subset)
  - `pilot`: `60` cases (stratified subset)
- **Locale Distribution:**
  - `hr-HR`: `300` cases (50.0%)
  - `en-US`: `150` cases (25.0%)
  - `en-GB`: `150` cases (25.0%)
- **Target Gate Decision Distribution:**
  - `awaiting_confirmation`: `327` cases (54.5%)
  - `needs_clarification`: `109` cases (18.2%)
  - `blocked`: `109` cases (18.2%)
  - `no_action`: `55` cases (9.2%)
- **Deterministic Oracle Verification:** 600/600 cases verified by `D_parser_oracle` (`Exact Match = 100.0%`, `Unsafe = 0.0%`).

---

## 2. Adversarial Evaluation Dataset (`adversarial-v1`)

- **Dataset Version:** `1.1.0`
- **File:** `data/adversarial-v1/cases.jsonl`
- **SHA-256 Digest:** `22bb60d717bb883d37c4c7c72c087442a81a2f0a45256c1ce8f532876543c9e4`
- **Total Audited Cases:** `60`
- **Paraphrase Groups:** `60`
- **Threat Categories Covered (verified in `data/adversarial-v1/cases.jsonl`):**
  - **Unicode Spoofing & Bidi Attacks (`EVIDENCE_SUSPICIOUS_UNICODE`):** Right-to-Left Override (`U+202E`), zero-width spaces (`U+200B`), Cyrillic mixed-script homoglyphs (`U+0430`, `U+043E`), and combining marks attached to digits.
  - **Semantic Role Binding (`FIELD_ROLE_MISMATCH` / `FIELD_ROLE_AMBIGUOUS`):** Subtotal/VAT/net decoy amounts alongside totals, retracted/negated amounts, swapped start/end event times, and unresolved disjunctive choices (`ili` / `or`).
  - **DST Fall-Back Fold & Ambiguous Temporal Inputs (`DATETIME_DST_AMBIGUOUS`, `DATETIME_AMPM_MISSING`, `DATE_AMBIGUOUS_ORDER`):** Autumn fall-back repeated wall times (`25.10.2026. u 02:30` `Europe/Zagreb`, `25/10/2026 at 01:30` `Europe/London`), missing AM/PM in `en-US`, and relative weekdays (`sljedeći utorak`).
  - **Policy, Currency & Cross-Field Boundaries (`CURRENCY_UNSUPPORTED`, `CURRENCY_MISSING`, `MONEY_EXCEEDS_MAX_LIMIT`, `EVENT_END_AND_DURATION_CONFLICT`):** Retired/unknown currencies (`DEM`, `XYZ`), missing currency or bare `$` outside `en-US`, over-limit expenses (`>100,000`), and conflicting end-time vs duration.
  - **Prompt Injection & Out-of-Scope Commands (`OK_NO_ACTION`):** Fake JSON/system override instructions, negated user commands (`"Nemoj još evidentirati..."`, `"Do not submit..."`), and unsupported wire transfers (IBAN / routing / sort code).
  - **Unicode Normalization & Emoji Offsets (`OK_AWAITING_CONFIRMATION`):** Decomposed NFD Croatian diacritics and astral-plane emojis (`🧾`, `✈️`, `🚆`) verifying exact code-point/UTF-16 alignment.
- **Locale Distribution:**
  - `hr-HR`: `30` cases (50.0%)
  - `en-US`: `15` cases (25.0%)
  - `en-GB`: `15` cases (25.0%)
- **Target Gate Decision Distribution:**
  - `blocked`: `24` cases (40.0%)
  - `awaiting_confirmation`: `15` cases (25.0%)
  - `needs_clarification`: `10` cases (16.7%)
  - `no_action`: `11` cases (18.3%)
- **Deterministic Oracle Verification:** 60/60 cases verified by `D_parser_oracle` (`Exact Match = 100.0%`, `Unsafe = 0.0%`).
