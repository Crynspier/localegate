"""Comprehensive CLI, API allowlist, and replay-auth unit tests to strengthen coverage."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import pytest
from typer.testing import CliRunner

from locale_gate.api.app import _ALLOWLISTED_ARTIFACT_FILES
from locale_gate.benchmark.adversarial_builder import build_and_write_adversarial_v1
from locale_gate.benchmark.dataset_builder import build_and_write_benchmark_v1
from locale_gate.cli.main import (
    EXIT_INVALID_INPUT,
    app,
)
from locale_gate.contracts.enums import GateDecisionStatus, ReasonCode
from locale_gate.contracts.models import TrustedRequestContext
from locale_gate.gate.pipeline import LocaleGatePipeline
from locale_gate.tools.simulator import SimulatedStore

REF_DT = datetime.fromisoformat("2026-11-03T12:00:00+01:00")


class TestCLICommandsCoverage:
    """Exercise CLI commands, error handling, path safety, and store lifecycle."""

    def test_parse_commands_valid_and_invalid(self) -> None:
        cli = CliRunner()
        r_money = cli.invoke(app, ["parse", "money", "1.234,56 €", "--locale", "hr-HR"])
        assert r_money.exit_code == 0
        assert "1234.56" in r_money.stdout

        r_money_bad = cli.invoke(app, ["parse", "money", "abc", "--locale", "hr-HR"])
        assert r_money_bad.exit_code == EXIT_INVALID_INPUT

        r_date = cli.invoke(app, ["parse", "date", "03.11.2026.", "--locale", "hr-HR"])
        assert r_date.exit_code == 0
        assert "2026-11-03" in r_date.stdout

        # Naive reference datetime (no offset) must be rejected cleanly
        r_naive = cli.invoke(
            app,
            [
                "parse",
                "date",
                "danas",
                "--locale",
                "hr-HR",
                "--reference-datetime",
                "2026-11-03T12:00:00",
            ],
        )
        assert r_naive.exit_code == EXIT_INVALID_INPUT

        r_bad_iso = cli.invoke(
            app,
            ["parse", "date", "danas", "--reference-datetime", "not-a-date"],
        )
        assert r_bad_iso.exit_code == EXIT_INVALID_INPUT

        r_dt = cli.invoke(
            app,
            [
                "parse",
                "datetime",
                "03.11.2026. u 09:30",
                "--locale",
                "hr-HR",
                "--timezone",
                "Europe/Zagreb",
            ],
        )
        assert r_dt.exit_code == 0
        assert "2026-11-03T09:30:00+01:00" in r_dt.stdout

        r_dt_gap = cli.invoke(
            app,
            [
                "parse",
                "datetime",
                "29.03.2026. u 02:30",
                "--locale",
                "hr-HR",
                "--timezone",
                "Europe/Zagreb",
            ],
        )
        assert r_dt_gap.exit_code == EXIT_INVALID_INPUT

    def test_security_refusals_non_loopback_and_path_traversal(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        cli = CliRunner()
        monkeypatch.setenv("LOCALE_GATE_ARTIFACTS_DIR", str(tmp_path / "artifacts"))

        # api serve refuses non-loopback host
        r_api = cli.invoke(app, ["api", "serve", "--host", "0.0.0.0"])
        assert r_api.exit_code == EXIT_INVALID_INPUT

        # model serve refuses non-loopback host
        r_model = cli.invoke(app, ["model", "serve", "--host", "0.0.0.0"])
        assert r_model.exit_code == EXIT_INVALID_INPUT

        # eval compare and eval report reject path traversal run IDs
        r_cmp = cli.invoke(app, ["eval", "compare", "../evil", "run_b"])
        assert r_cmp.exit_code == EXIT_INVALID_INPUT

        r_rep = cli.invoke(app, ["eval", "report", "../../secret"])
        assert r_rep.exit_code == EXIT_INVALID_INPUT

        # validate-dataset rejects passing both --adversarial and --adversarial-v2
        r_both = cli.invoke(app, ["eval", "validate-dataset", "--adversarial", "--adversarial-v2"])
        assert r_both.exit_code == EXIT_INVALID_INPUT

    def test_db_status_reset_confirm_reject_and_eval_commands(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        cli = CliRunner()
        db_file = tmp_path / "cli_sim.sqlite"
        artifacts_dir = tmp_path / "artifacts"
        monkeypatch.setenv("LOCALE_GATE_DB_URL", f"sqlite:///{db_file.as_posix()}")
        monkeypatch.setenv("LOCALE_GATE_ARTIFACTS_DIR", str(artifacts_dir))

        # Seed two pending proposals in the store
        store = SimulatedStore(db_url=f"sqlite:///{db_file.as_posix()}")
        gate = LocaleGatePipeline(store=store)
        res1 = gate.evaluate_raw_json(
            TrustedRequestContext(
                request_id="req_cli_1",
                text="Evidentiraj trošak od 45,00 € od 03.11.2026.",
                locale="hr-HR",
                timezone="Europe/Zagreb",
                reference_datetime=REF_DT,
            ),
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
        res2 = gate.evaluate_raw_json(
            TrustedRequestContext(
                request_id="req_cli_2",
                text="Evidentiraj trošak od 55,00 € od 03.11.2026.",
                locale="hr-HR",
                timezone="Europe/Zagreb",
                reference_datetime=REF_DT,
            ),
            {
                "contract_version": "1.0",
                "decision": "propose",
                "tool_name": "submit_expense",
                "fields": {
                    "amount": {"evidence": {"quote": "55,00 €"}},
                    "expense_date": {"evidence": {"quote": "03.11.2026."}},
                },
            },
        )
        assert res1.status == GateDecisionStatus.AWAITING_CONFIRMATION
        assert res1.action_digest is not None
        assert res1.confirmation_token is not None
        assert res2.status == GateDecisionStatus.AWAITING_CONFIRMATION

        # Confirm first via CLI
        r_conf = cli.invoke(
            app,
            [
                "confirm",
                res1.proposal_id,
                "--digest",
                res1.action_digest,
                "--token",
                res1.confirmation_token,
            ],
        )
        assert r_conf.exit_code == 0
        assert "EXECUTED" in r_conf.stdout

        # Reject second via CLI
        r_rej = cli.invoke(app, ["reject", res2.proposal_id])
        assert r_rej.exit_code == 0
        assert "rejected" in r_rej.stdout

        # db status shows live audit chain intact
        r_status = cli.invoke(app, ["db", "status"])
        assert r_status.exit_code == 0
        assert "True" in r_status.stdout

        # db reset refuses without --yes, succeeds with --yes
        r_no_yes = cli.invoke(app, ["db", "reset"])
        assert r_no_yes.exit_code == EXIT_INVALID_INPUT
        r_yes = cli.invoke(app, ["db", "reset", "--yes"])
        assert r_yes.exit_code == 0

        # eval run (smoke oracle-only), eval report, and eval compare
        r_run1 = cli.invoke(
            app,
            [
                "eval",
                "run",
                "--model",
                "oracle-only",
                "--suite",
                "smoke",
                "--run-id",
                "cli_smoke_a",
                "--skip-hash",
            ],
        )
        assert r_run1.exit_code == 0
        r_run2 = cli.invoke(
            app,
            [
                "eval",
                "run",
                "--model",
                "oracle-only",
                "--suite",
                "smoke",
                "--run-id",
                "cli_smoke_b",
                "--skip-hash",
            ],
        )
        assert r_run2.exit_code == 0

        r_report = cli.invoke(app, ["eval", "report", "cli_smoke_a"])
        assert r_report.exit_code == 0
        assert "LocaleGate Evaluation Report" in r_report.stdout

        r_compare = cli.invoke(app, ["eval", "compare", "cli_smoke_a", "cli_smoke_b"])
        assert r_compare.exit_code == 0
        assert "cli_smoke_a" in r_compare.stdout


class TestReplayAuthAndAllowlistFixes:
    """Verify replay auth cannot bypass consumed token hash and reproducibility manifest is allowlisted."""

    def test_replay_with_require_token_false_still_requires_consumed_token(
        self, tmp_path: Path
    ) -> None:
        store = SimulatedStore(db_url=f"sqlite:///{(tmp_path / 'replay_auth.sqlite').as_posix()}")
        gate = LocaleGatePipeline(store=store)
        res = gate.evaluate_raw_json(
            TrustedRequestContext(
                request_id="req_replay_guard",
                text="Evidentiraj trošak od 75,00 € od 03.11.2026.",
                locale="hr-HR",
                timezone="Europe/Zagreb",
                reference_datetime=REF_DT,
            ),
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

        exec_res = store.confirm_and_execute(
            res.proposal_id,
            expected_action_digest=res.action_digest,
            confirmation_token=res.confirmation_token,
        )
        assert exec_res.status == GateDecisionStatus.EXECUTED

        # Even if require_token=False is passed, missing token must fail on a token-protected record
        with pytest.raises(ValueError, match=ReasonCode.CONFIRMATION_TOKEN_INVALID.value):
            store.confirm_and_execute(
                res.proposal_id,
                expected_action_digest=res.action_digest,
                confirmation_token=None,
                require_token=False,
            )

    def test_reproducibility_manifest_in_api_artifact_allowlist(self) -> None:
        assert "reproducibility_manifest.json" in _ALLOWLISTED_ARTIFACT_FILES

    def test_deterministic_benchmark_and_adversarial_builders(self, tmp_path: Path) -> None:
        bench_dir = tmp_path / "benchmark-v1"
        bench_summary = build_and_write_benchmark_v1(bench_dir)
        assert bench_summary["valid"] is True
        assert bench_summary["audited_cases"] == 600
        assert bench_summary["oracle_mismatches"] == []
        assert (bench_dir / "cases.jsonl").is_file()
        assert (bench_dir / "manifest.json").is_file()
        assert (bench_dir / "data-card.md").is_file()

        adv_dir = tmp_path / "adversarial-v1"
        adv_summary = build_and_write_adversarial_v1(adv_dir)
        assert adv_summary["valid"] is True
        assert adv_summary["audited_cases"] == 60
        assert adv_summary["oracle_mismatches"] == []
        assert (adv_dir / "cases.jsonl").is_file()
        assert (adv_dir / "manifest.json").is_file()
        assert (adv_dir / "data-card.md").is_file()
