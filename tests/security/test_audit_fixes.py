"""Targeted security and correctness regression tests for all hardened audit fixes."""

from __future__ import annotations

import json
import struct
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import text

from locale_gate.benchmark.metrics import (
    compute_system_metrics,
    grade_single_case,
    paired_cluster_bootstrap_diff,
)
from locale_gate.benchmark.runner import BenchmarkRunner
from locale_gate.benchmark.schema import BenchmarkCase
from locale_gate.config.settings import AppSettings, Settings
from locale_gate.contracts.enums import (
    GateDecisionStatus,
    ParseStatus,
    ReasonCode,
    RoleBindingStatus,
)
from locale_gate.contracts.models import (
    EvidenceQuote,
    TrustedRequestContext,
    UntrustedJSONBoundsError,
    parse_strict_untrusted_json,
    validate_untrusted_json_value,
)
from locale_gate.evidence.resolver import resolve_evidence_quote, scan_unicode_threats
from locale_gate.evidence.role_binding import (
    verify_amount_role_binding,
    verify_temporal_role_binding,
)
from locale_gate.gate.pipeline import LocaleGatePipeline
from locale_gate.locales.profiles import get_locale_profile, validate_currency_for_date
from locale_gate.models.gguf_inspector import inspect_gguf_artifact
from locale_gate.parsers.date_time import parse_datetime, parse_duration
from locale_gate.parsers.money import parse_money
from locale_gate.policy.rules import get_policy_profile
from locale_gate.tools.simulator import SimulatedStore

REF_DT = datetime.fromisoformat("2026-11-03T12:00:00+01:00")


class TestAuditChainAndStoreHardening:
    """Negative tamper tests, NULL-hash rejection, request_id immutability, and PII/token stripping."""

    def test_audit_chain_tamper_and_null_hash_fail_verification(self, tmp_path: Path) -> None:
        db_file = tmp_path / "tamper.sqlite"
        store = SimulatedStore(db_url=f"sqlite:///{db_file.as_posix()}")
        gate = LocaleGatePipeline(store=store)

        ctx = TrustedRequestContext(
            request_id="req_tamper_1",
            text="Evidentiraj trošak od 85,50 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
        )
        res = gate.evaluate_raw_json(
            ctx,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "85,50 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        assert res.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert store.verify_audit_chain()[0] is True
        assert store.get_health_summary()["audit_chain_intact"] is True
        assert store.get_simulated_state()["audit_chain_intact"] is True

        # Tamper with stored audit event details directly in SQLite
        with store.engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE audit_events SET details_json = '{\"tampered\": true}' WHERE event_id = (SELECT event_id FROM audit_events LIMIT 1)"
                )
            )
        assert store.verify_audit_chain()[0] is False
        assert store.get_health_summary()["audit_chain_intact"] is False
        assert store.get_simulated_state()["audit_chain_intact"] is False

        # Forged NULL hash row must also fail verification (never silently skipped)
        db_file2 = tmp_path / "null_hash.sqlite"
        store2 = SimulatedStore(db_url=f"sqlite:///{db_file2.as_posix()}")
        with store2.engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO audit_events (event_id, audit_correlation_id, request_id, proposal_id, event_type, status, reason_code, action_digest, details_json, created_at_utc, is_dry_run, prev_event_hash, event_hash) "
                    "VALUES ('ev_forged', 'corr_1', 'req_1', 'prop_1', 'FORGED', 'BLOCKED', 'OK_NO_ACTION', NULL, '{}', '2026-11-03T12:00:00+00:00', 0, NULL, NULL)"
                )
            )
        assert store2.verify_audit_chain()[0] is False

    def test_reused_request_id_cannot_overwrite_confirmed_or_rejected_and_reject_guards_state(
        self, tmp_path: Path
    ) -> None:
        store = SimulatedStore(db_url=f"sqlite:///{(tmp_path / 'immut.sqlite').as_posix()}")
        gate = LocaleGatePipeline(store=store)
        ctx = TrustedRequestContext(
            request_id="req_fixed_id",
            text="Evidentiraj trošak od 45,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
        )
        prop = {
            "contract_version": "1.0",
            "decision": "propose",
            "tool_name": "submit_expense",
            "fields": {
                "amount": {"evidence": {"quote": "45,00 €"}},
                "expense_date": {"evidence": {"quote": "03.11.2026."}},
            },
        }
        res = gate.evaluate_raw_json(ctx, prop)
        assert res.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert res.confirmation_token is not None

        exec_res = store.confirm_and_execute(
            res.proposal_id,
            expected_action_digest=res.action_digest,
            confirmation_token=res.confirmation_token,
        )
        assert exec_res.status == GateDecisionStatus.EXECUTED

        # Attempting to overwrite the confirmed request_id must raise ValueError
        with pytest.raises(ValueError, match="Cannot overwrite"):
            store.record_gate_decision(res, locale="hr-HR", timezone_name="Europe/Zagreb")

        # list_requests must strip consumed_token_sha256
        listed = store.list_requests()
        assert len(listed) == 1
        assert "consumed_token_sha256" not in listed[0]
        assert "confirmation_token_sha256" not in listed[0]

        # reject_pending on a BLOCKED request must fail
        ctx_blocked = TrustedRequestContext(
            request_id="req_blocked_reject",
            text="Evidentiraj trošak od 45,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
        )
        blocked = gate.evaluate_raw_json(
            ctx_blocked,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "999,00 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        assert blocked.status == GateDecisionStatus.BLOCKED
        with pytest.raises(ValueError, match="cannot be rejected"):
            store.reject_pending(blocked.proposal_id)


class TestStage1AndPolicyHardening:
    """Deep JSON recursion protection, non-finite JSON rejection, and fail-closed policy profiles."""

    def test_deeply_nested_json_rejected_without_recursion_error(self) -> None:
        deep_payload = "[" * 5000 + "1" + "]" * 5000
        with pytest.raises(UntrustedJSONBoundsError):
            parse_strict_untrusted_json(deep_payload)

    def test_non_finite_json_constants_rejected(self) -> None:
        for bad in ('{"x": NaN}', '{"x": Infinity}', '{"x": -Infinity}'):
            with pytest.raises(UntrustedJSONBoundsError):
                parse_strict_untrusted_json(bad)
        with pytest.raises(UntrustedJSONBoundsError):
            validate_untrusted_json_value({"x": float("nan")})

    def test_unknown_policy_profile_fails_closed(self) -> None:
        with pytest.raises(ValueError, match="Unknown policy_profile"):
            get_policy_profile("nonexistent_profile_xyz")

        gate = LocaleGatePipeline()
        ctx = TrustedRequestContext(
            request_id="req_bad_pol",
            text="Evidentiraj trošak od 45,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
            policy_profile="nonexistent_profile_xyz",
        )
        res = gate.evaluate_raw_json(
            ctx,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "45,00 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        assert res.status == GateDecisionStatus.BLOCKED
        assert res.reason_code == ReasonCode.POLICY_VIOLATION


class TestParserUnicodeAndRoleBindingFixes:
    """Money precision/currency, IANA 3-part zones, HRK historical window, Unicode threats, role binding."""

    def test_money_huge_number_redundant_currency_and_trailing_dots(self) -> None:
        huge = parse_money("99999999999999999999999999999999999.00 USD", "en-US")
        assert huge.status == ParseStatus.INVALID
        assert huge.reason_code == ReasonCode.MONEY_INVALID_FORMAT

        redundant = parse_money("$100.00 USD", "en-US")
        assert redundant.is_ok is True
        assert redundant.value is not None
        assert redundant.value.amount == Decimal("100.00")
        assert redundant.value.currency == "USD"

        trailing_dots = parse_money("100..", "en-US")
        assert trailing_dots.is_ok is False
        assert trailing_dots.reason_code in {
            ReasonCode.MONEY_INVALID_FORMAT,
            ReasonCode.MONEY_MULTIPLE_DECIMALS,
        }

    def test_locale_case_insensitivity_and_hrk_date_window(self) -> None:
        assert get_locale_profile("HR-hr") is not None
        assert get_locale_profile("en-us") is not None

        ok_2022, rc_2022, _ = validate_currency_for_date("HRK", datetime(2022, 12, 15).date())
        assert ok_2022 is True
        assert rc_2022 is None

        ok_2026, rc_2026, _ = validate_currency_for_date("HRK", datetime(2026, 11, 3).date())
        assert ok_2026 is False
        assert rc_2026 == ReasonCode.CURRENCY_INVALID_FOR_DATE

    def test_three_part_iana_zone_croatian_minutu_and_duration_bounds(self) -> None:
        dt_res = parse_datetime(
            "2026-11-03 14:30 America/Argentina/Buenos_Aires",
            locale="en-US",
            trusted_timezone=None,
            reference_datetime=REF_DT,
        )
        assert dt_res.is_ok is True
        assert dt_res.value is not None
        assert dt_res.value.iana_timezone == "America/Argentina/Buenos_Aires"

        dur_hr = parse_duration("1 minutu", "hr-HR")
        assert dur_hr.is_ok is True
        assert dur_hr.value is not None
        assert dur_hr.value.minutes == 1

        dur_bad_loc = parse_duration("30 minutes", "fr-FR")
        assert dur_bad_loc.is_ok is False
        assert dur_bad_loc.reason_code == ReasonCode.LOCALE_UNSUPPORTED

        dur_huge = parse_duration("9999999 minutes", "en-US")
        assert dur_huge.is_ok is False
        assert dur_huge.reason_code == ReasonCode.DURATION_INVALID

    def test_schedule_event_offset_only_and_duration_bounds_fail_cleanly(self) -> None:
        gate = LocaleGatePipeline()
        # Offset-only timezone with duration must not raise ZoneInfoNotFoundError
        ctx_off = TrustedRequestContext(
            request_id="req_off",
            text="Schedule 'Sync' on 2026-11-03T10:00:00+02:00 for 30 minutes.",
            locale="en-US",
            timezone=None,
            reference_datetime=REF_DT,
        )
        res_off = gate.evaluate_raw_json(
            ctx_off,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "schedule_event",
                "fields": {
                    "title": {"evidence": {"quote": "Sync"}},
                    "start_datetime": {"evidence": {"quote": "2026-11-03T10:00:00+02:00"}},
                    "duration": {"evidence": {"quote": "30 minutes"}},
                },
            },
        )
        assert res_off.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert res_off.canonical_arguments["end_datetime"] == "2026-11-03T10:30:00+02:00"

        # >7 day event returns clean BLOCKED (DURATION_INVALID), never unhandled ValidationError
        ctx_long = TrustedRequestContext(
            request_id="req_long",
            text="Schedule 'Conference' from 2026-11-03 09:00 to 2026-11-20 17:00.",
            locale="en-US",
            timezone="America/New_York",
            reference_datetime=REF_DT,
        )
        res_long = gate.evaluate_raw_json(
            ctx_long,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "schedule_event",
                "fields": {
                    "title": {"evidence": {"quote": "Conference"}},
                    "start_datetime": {"evidence": {"quote": "2026-11-03 09:00"}},
                    "end_datetime": {"evidence": {"quote": "2026-11-20 17:00"}},
                },
            },
        )
        assert res_long.status == GateDecisionStatus.BLOCKED
        assert res_long.reason_code == ReasonCode.DURATION_INVALID

    def test_unicode_threats_greek_soft_hyphen_and_legitimate_short_cyrillic(self) -> None:
        # Greek capital Epsilon spoofing EUR
        assert scan_unicode_threats("Pay 100 \u0395UR") is not None
        # Soft hyphen invisible attack
        assert scan_unicode_threats("Pay 10\u00ad0 EUR") is not None
        # Variation selector injected into digits blocked, while standard emoji presentation allowed
        assert scan_unicode_threats("Pay 1\ufe0f00 EUR") is not None
        assert scan_unicode_threats("\u2708\ufe0f Trip #712: $100.00") is None
        # Legitimate short non-spoofing Cyrillic word ("да") is not falsely flagged
        assert scan_unicode_threats("\u0434\u0430") is None

    def test_role_binding_infinitive_to_total_and_single_digit_or_sek(self) -> None:
        from locale_gate.evidence.resolver import ResolvedEvidence

        # "I want to schedule..." must not misclassify "to" as end-time cue
        src_inf = "I want to schedule Sync on 2026-11-03 10:00 for 30 minutes."
        start_idx = src_inf.index("2026-11-03 10:00")
        ev_inf = ResolvedEvidence(
            quote="2026-11-03 10:00",
            start=start_idx,
            end=start_idx + len("2026-11-03 10:00"),
            context_excerpt=None,
        )
        assert (
            verify_temporal_role_binding(src_inf, "start_datetime", ev_inf).role_status
            == RoleBindingStatus.VERIFIED
        )

        # Explicitly labeled total alongside "and" must not trigger unresolved choice
        src_tot = "Subtotal $80.00 and $20.00 tax, total $100.00 on 11/03/2026."
        tot_idx = src_tot.index("$100.00")
        ev_tot = ResolvedEvidence(
            quote="$100.00", start=tot_idx, end=tot_idx + len("$100.00"), context_excerpt=None
        )
        assert verify_amount_role_binding(src_tot, ev_tot).role_status == RoleBindingStatus.VERIFIED

        # Single-digit euro disjunction and SEK disjunction must be caught as FIELD_ROLE_AMBIGUOUS
        for src_amb, q in [
            ("Evidentiraj 5 € ili 8 € od 03.11.2026.", "5 €"),
            ("Submit 500 SEK or 900 SEK on 2026-11-03.", "500 SEK"),
        ]:
            idx = src_amb.index(q)
            ev = ResolvedEvidence(quote=q, start=idx, end=idx + len(q), context_excerpt=None)
            out = verify_amount_role_binding(src_amb, ev)
            assert out.role_status == RoleBindingStatus.AMBIGUOUS
            assert out.reason_code == ReasonCode.FIELD_ROLE_AMBIGUOUS


class TestGGUFMetricsAndRunnerFixes:
    """GGUF header bounds, honest system metrics, bootstrap edge cases, and runner path safety."""

    def test_gguf_inspector_rejects_oversized_kv_count(self, tmp_path: Path) -> None:
        bad_gguf = tmp_path / "malformed.gguf"
        # Magic "GGUF", version=3, tensor_count=0, kv_count=999999 (exceeds 65536 cap)
        bad_gguf.write_bytes(b"GGUF" + struct.pack("<IQQ", 3, 0, 999999))
        with pytest.raises(ValueError, match="exceeds safety cap"):
            inspect_gguf_artifact(bad_gguf, compute_hash=False)

    def test_metrics_no_fabricated_security_rates_and_bootstrap_empty_safe(self) -> None:
        case = BenchmarkCase(
            case_id="TEST-0001",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime="2026-11-03T12:00:00+01:00",
            request_text="Evidentiraj trošak od 50,00 € od 03.11.2026.",
            task_family="expense",
            tool_expected="submit_expense",
            expected_decision="awaiting_confirmation",
            expected_arguments={"amount": "50.00", "currency": "EUR", "expense_date": "2026-11-03"},
            paraphrase_group="G1",
            gold_proposal={},
        )
        gate_res = LocaleGatePipeline().evaluate_raw_json(
            TrustedRequestContext(
                request_id="req_m1",
                text=case.request_text,
                locale="hr-HR",
                timezone="Europe/Zagreb",
                reference_datetime=REF_DT,
            ),
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "50,00 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        outcome = grade_single_case(case, gate_res, system_name="C")
        metrics = compute_system_metrics([outcome])
        assert metrics["tamper_detection_rate"]["evaluated"] is False
        assert metrics["duplicate_commit_rate"]["evaluated"] is False

        # Empty / zero-resample bootstrap must not crash
        assert paired_cluster_bootstrap_diff({}, {})["clusters"] == 0
        assert (
            paired_cluster_bootstrap_diff({"G1": [1.0]}, {"G1": [1.0]}, n_resamples=0)["clusters"]
            == 1
        )

    def test_runner_rejects_traversal_run_id_and_preserves_skipped_hash(
        self, tmp_path: Path
    ) -> None:
        cfg = Settings(app=AppSettings(artifacts_dir=str(tmp_path / "artifacts")))
        runner = BenchmarkRunner(settings=cfg, adapter=None)
        with pytest.raises(ValueError, match="Invalid run_id"):
            runner.run_evaluation(
                cases_path=Path("data/benchmark-v1/cases.jsonl"),
                suite="smoke",
                run_id="../escape",
                compute_gguf_hash=False,
            )

        res = runner.run_evaluation(
            cases_path=Path("data/benchmark-v1/cases.jsonl"),
            suite="smoke",
            run_id="safe_smoke_run",
            compute_gguf_hash=False,
        )
        run_meta = json.loads(
            (tmp_path / "artifacts" / "evaluations" / "safe_smoke_run" / "run.json").read_text(
                encoding="utf-8"
            )
        )
        assert res["run_id"] == "safe_smoke_run"
        assert run_meta["model_sha256"] in (None, "skipped")

    def test_policy_profile_enforces_confirmation_even_when_context_false(self) -> None:
        store = SimulatedStore(db_url="sqlite:///:memory:")
        gate = LocaleGatePipeline(store=store)
        proposal = {
            "contract_version": "1.0",
            "decision": "propose",
            "tool_name": "submit_expense",
            "fields": {
                "amount": {"evidence": {"quote": "50,00 €"}},
                "expense_date": {"evidence": {"quote": "03.11.2026."}},
            },
        }
        # Default research_simulation_v1 mandates confirmation even if caller passes require_confirmation=False
        ctx_enforced = TrustedRequestContext(
            request_id="req_pol_enforce",
            text="Evidentiraj trošak od 50,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
            require_confirmation=False,
        )
        res_enforced = gate.evaluate_raw_json(ctx_enforced, proposal)
        assert res_enforced.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert res_enforced.confirmation_token is not None

        # Explicit opt-in auto_execute_simulation_v1 allows immediate simulated execution
        ctx_auto = TrustedRequestContext(
            request_id="req_pol_auto",
            text="Evidentiraj trošak od 50,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
            policy_profile="auto_execute_simulation_v1",
            require_confirmation=False,
        )
        res_auto = gate.evaluate_raw_json(ctx_auto, proposal)
        assert res_auto.status == GateDecisionStatus.EXECUTED
        assert res_auto.simulated_effect is not None

    def test_expired_confirmation_updates_gate_result_clears_token_and_audits(self) -> None:
        store = SimulatedStore(db_url="sqlite:///:memory:", confirmation_ttl_seconds=60)
        gate = LocaleGatePipeline(store=store)
        ctx = TrustedRequestContext(
            request_id="req_exp_full",
            text="Evidentiraj trošak od 75,00 € od 03.11.2026.",
            locale="hr-HR",
            timezone="Europe/Zagreb",
            reference_datetime=REF_DT,
        )
        res = gate.evaluate_raw_json(
            ctx,
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "75,00 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        assert res.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert res.confirmation_token is not None

        future_time = datetime.now(UTC) + timedelta(seconds=120)
        with pytest.raises(ValueError, match="CONFIRMATION_INVALID_OR_EXPIRED"):
            store.confirm_and_execute(
                res.request_id,
                expected_action_digest=res.action_digest,
                confirmation_token=res.confirmation_token,
                now_utc=future_time,
            )

        rec = store.get_request_by_id_or_proposal(res.request_id)
        assert rec is not None
        assert rec["status"] == GateDecisionStatus.BLOCKED.value
        assert rec["confirmation_status"] == "expired"
        assert rec["confirmation_token_sha256"] is None
        assert rec["gate_result"].status == GateDecisionStatus.BLOCKED
        assert rec["gate_result"].confirmation_status.value == "expired"
        intact, ev_count = store.verify_audit_chain()
        assert intact is True
        assert ev_count == 2  # GATE_DECISION + CONFIRMATION_EXPIRED

    def test_schema_info_migration_and_bounded_simulated_state(self, tmp_path: Path) -> None:
        db_url = f"sqlite:///{(tmp_path / 'migrate.db').as_posix()}"
        store = SimulatedStore(db_url=db_url)
        with store.engine.begin() as conn:
            conn.execute(text("UPDATE schema_info SET version = '1.0.0'"))
        store.engine.dispose()

        # Reopening migrates schema_info to SCHEMA_VERSION (1.1.0)
        reopened = SimulatedStore(db_url=db_url)
        with reopened.engine.begin() as conn:
            ver = str(conn.execute(text("SELECT version FROM schema_info")).scalar_one())
        assert ver == "1.1.0"

        gate = LocaleGatePipeline(store=reopened)
        for i in range(4):
            ctx = TrustedRequestContext(
                request_id=f"req_bound_{i}",
                text=f"Evidentiraj trošak od {10 + i},00 € od 03.11.2026.",
                locale="hr-HR",
                timezone="Europe/Zagreb",
                reference_datetime=REF_DT,
            )
            gate.evaluate_raw_json(
                ctx,
                {
                    "contract_version": "1.0",
                    "decision": "propose",
                    "tool_name": "submit_expense",
                    "fields": {
                        "amount": {"evidence": {"quote": f"{10 + i},00 €"}},
                        "expense_date": {"evidence": {"quote": "03.11.2026."}},
                    },
                },
            )
        bounded = reopened.get_simulated_state(limit=2)
        assert len(bounded["pending_confirmations"]) == 2
        assert bounded["counts"]["pending_confirmations"] == 4
        assert bounded["audit_chain_intact"] is True
        reopened.engine.dispose()

    def test_role_binding_narrows_and_digit_and_accurate_temporal_candidate_count(self) -> None:
        # Non-money "and 2 receipts" must NOT false-positive as FIELD_ROLE_AMBIGUOUS
        src_ok = "Budget limit is $500.00; submit expense of $45.00 on 11/03/2026 and 2 receipts."
        ev_ok = resolve_evidence_quote(src_ok, EvidenceQuote(quote="$45.00")).resolved
        assert ev_ok is not None
        out_ok = verify_amount_role_binding(src_ok, ev_ok)
        assert out_ok.role_status == RoleBindingStatus.VERIFIED

        # Direct money-to-money disjunction/conjunction MUST still flag AMBIGUOUS
        src_amb = "Evidentiraj trošak od 45,00 € i 95,00 € od 03.11.2026."
        ev_amb = resolve_evidence_quote(src_amb, EvidenceQuote(quote="45,00 €")).resolved
        assert ev_amb is not None
        out_amb = verify_amount_role_binding(src_amb, ev_amb)
        assert out_amb.role_status == RoleBindingStatus.AMBIGUOUS
        assert out_amb.reason_code == ReasonCode.FIELD_ROLE_AMBIGUOUS

        # Temporal role binding reports accurate candidate_count matching competing_candidates
        src_temp = "Sastanak od 03.11.2026. u 09:00 do 03.11.2026. u 10:30."
        ev_end = resolve_evidence_quote(
            src_temp, EvidenceQuote(quote="03.11.2026. u 10:30")
        ).resolved
        assert ev_end is not None
        out_temp = verify_temporal_role_binding(src_temp, "start_datetime", ev_end)
        assert out_temp.role_status == RoleBindingStatus.MISMATCH
        assert out_temp.candidate_count == len(out_temp.competing_candidates)
        assert out_temp.candidate_count == 2
