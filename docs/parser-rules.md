# Deterministic Locale Parser Rules (`v1.1.0`)

All parsers in [`src/locale_gate/parsers/`](../src/locale_gate/parsers/) are pure, deterministic Python functions that require zero ML/LLM dependencies.

## Supported Locale Profiles

| Locale Tag | Decimal Separator | Grouping Separators | Date Order | Default Time Convention | Unambiguous Symbol Map |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `hr-HR` | `,` | `.`, `U+0020`, `U+00A0`, `U+202F` | `DMY` (`DD.MM.YYYY.`, `DD/MM/YYYY`) | 24-hour (`09:30`, `14:00h`) | `€ -> EUR`, `£ -> GBP`, `¥ -> JPY`, `US$ -> USD` (bare `$` is ambiguous) |
| `en-US` | `.` | `,`, `U+0020`, `U+00A0`, `U+202F` | `MDY` (`MM/DD/YYYY`) | 12h AM/PM or 24h | `$ -> USD`, `US$ -> USD`, `€ -> EUR`, `£ -> GBP`, `¥ -> JPY` |
| `en-GB` | `.` | `,`, `U+0020`, `U+00A0`, `U+202F` | `DMY` (`DD/MM/YYYY`) | 24h or 12h AM/PM | `£ -> GBP`, `€ -> EUR`, `¥ -> JPY`, `US$ -> USD` (bare `$` is ambiguous) |

Locale tags are matched case-insensitively per BCP 47 (e.g., `hr-HR` and `HR-hr` resolve identically).

## Money & Currency Rules (`parse_money`, `parse_currency`)

1. **No Binary Float Conversion:** Numeric bodies are validated character-by-character and converted directly to `decimal.Decimal`. Excessively large or unquantizable values fail cleanly with `MONEY_INVALID_FORMAT`.
2. **Grouping Validation:** When grouping separators are present, the leading group must have `1..3` digits (not starting with `0`), and every subsequent integer group must have **3 digits**. Mixed grouping separators in a single number are rejected (`MONEY_INVALID_GROUPING`). Ambiguous 3-digit fractional-looking dot patterns under `hr-HR` without a decimal comma (e.g. `"1.200 €"` when strict ambiguity rules apply) follow the profile's explicit disambiguation rules (`MONEY_AMBIGUOUS_LOCALE`).
3. **Minor-Unit Precision:** Amounts are quantized to the ISO 4217 currency's `minor_units` (`2` for `EUR`, `USD`, `GBP`, `CHF`, `CAD`, `AUD`, etc.; `0` for `JPY`, `KRW`, `ISK`; `3` for `BHD`, `KWD`, `OMR`, `TND`). Any fractional precision exceeding `minor_units` is rejected (`MONEY_EXCESS_PRECISION`)—never rounded.
4. **Unsupported, Historical & Ambiguous Currencies:**
   - Unrecognized or unsupported currencies (e.g. `DEM`, `XYZ`) are rejected (`CURRENCY_UNSUPPORTED`).
   - Historical `HRK` (Croatian Kuna, active `1994-05-30` to `2022-12-31`, replaced by `EUR`) is accepted only for expense dates within its historical validity window and rejected with `CURRENCY_INVALID_FOR_DATE` outside it.
   - Bare `"$"` is resolved to `USD` only in `en-US` and flagged as `AMBIGUOUS` (`CURRENCY_MISSING`) in `hr-HR` and `en-GB`.
   - Redundant matching currency markers (e.g. `"$100.00 USD"`) are accepted; conflicting markers (e.g. `"$100.00 EUR"`) are rejected (`CURRENCY_CONFLICT`).

## Date, Datetime, Timezone & DST Rules (`parse_date`, `parse_datetime`, `parse_duration`)

1. **Croatian Dates (`hr-HR`):** Accepts `DD.MM.YYYY.` and `DD. MM. YYYY.` (with or without trailing dot), ISO `YYYY-MM-DD`, and `DD/MM/YYYY` interpreted deterministically in `DMY` order under the trusted `hr-HR` profile.
2. **Explicit Year Required:** Dates omitting a year (`03.11.`, `11/03`, `3 November`) return `AMBIGUOUS` (`DATE_YEAR_MISSING`) rather than guessing the current year.
3. **Relative Dates:** `"danas"`, `"sutra"`, `"prekosutra"`, `"jučer"` (`hr-HR`) and `"today"`, `"tomorrow"`, `"yesterday"` (`en-US`, `en-GB`) require an injected timezone-aware `reference_datetime` (`DATE_RELATIVE_MISSING_REF` if absent). Relative weekday phrases (`"sljedeći utorak"`, `"next Friday"`) return `AMBIGUOUS` (`DATE_AMBIGUOUS_ORDER`) under `research_simulation_v1`.
4. **IANA Timezone & DST Transitions (`Europe/Zagreb`, etc.):**
   - Multi-segment IANA zones (including 3-part zones such as `America/Argentina/Buenos_Aires`) and explicit UTC offsets are supported; unknown IANA names fail closed with `TIMEZONE_INVALID`.
   - **Spring-Forward Gap:** Nonexistent local wall-clock times (e.g. `2026-03-29 02:30` in `Europe/Zagreb`) are detected by round-tripping through UTC and rejected as `INVALID` (`DATETIME_DST_NONEXISTENT`).
   - **Autumn Fall-Back Fold:** Repeated local wall-clock times (e.g. `2026-10-25 02:30` in `Europe/Zagreb`, occurring in both CEST `+02:00` and CET `+01:00`) are detected when no explicit UTC offset is provided in the quote and flagged as `AMBIGUOUS` (`DATETIME_DST_AMBIGUOUS`) with both RFC 3339 candidates.
5. **Durations (`parse_duration`):** Enforces locale allowlisting (`LOCALE_UNSUPPORTED`) and bounded duration checks (`DURATION_INVALID`, capped at 10,080 minutes / 7 days for `schedule_event`).
