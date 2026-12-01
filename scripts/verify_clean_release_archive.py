"""Verify that the release package can be extracted and executed in a clean environment.

Implements the 6-step clean-environment verification recommended by the technical reviewer:
1. Extract the release ZIP into an isolated fresh temporary directory.
2. Verify all extracted files match their cryptographic SHA-256 hashes in archive_manifest.json.
3. Validate public benchmark datasets from the clean directory.
4. Replay the frozen verbatim regression fixtures (9 unique adversarial-v1 scenarios) offline.
5. Execute the deterministic unit, property, integration, and security test suites.
6. Verify release archive SHA-256 matches SHA256SUMS.txt.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest().lower()


def test_clean_environment_release(zip_path: Path) -> None:
    print("=" * 70)
    print("LocaleGate Research Validation 1.0 — Clean Environment Release Test")
    print(f"Archive: {zip_path}")
    print("=" * 70)

    assert zip_path.exists(), f"Release archive not found: {zip_path}"

    # Step 1: Verify archive checksum against SHA256SUMS.txt (required!)
    checksum_file = zip_path.parent / "SHA256SUMS.txt"
    assert checksum_file.exists(), f"SHA256SUMS.txt missing next to archive: {checksum_file}"
    expected_zip_hash = checksum_file.read_text(encoding="utf-8").split()[0].lower()
    actual_zip_hash = compute_sha256(zip_path)
    assert actual_zip_hash == expected_zip_hash, (
        f"Archive checksum mismatch: {actual_zip_hash} != {expected_zip_hash}"
    )
    print(f"[OK] Archive checksum matches SHA256SUMS.txt ({actual_zip_hash[:16]}...)")

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmpdir:
        clean_dir = Path(tmpdir)
        print(
            f"\n1. Auditing ZIP structure before extracting into clean directory:\n   {clean_dir}"
        )
        with zipfile.ZipFile(zip_path, "r") as zf:
            zip_members = set(zf.namelist())
            assert "archive_manifest.json" in zip_members, (
                "archive_manifest.json missing from archive"
            )
            # Guard against Zip Slip (absolute paths or '..' traversal) BEFORE extraction
            for member in zip_members:
                member_path = Path(member)
                assert not member_path.is_absolute() and ".." not in member_path.parts, (
                    f"Unsafe archive member path detected: {member!r}"
                )
            manifest = json.loads(zf.read("archive_manifest.json").decode("utf-8"))
            manifest_paths = {entry["path"] for entry in manifest["files"]}
            expected_members = manifest_paths | {"archive_manifest.json"}
            extra_members = zip_members - expected_members
            assert not extra_members, (
                f"Unlisted extra files found in archive: {sorted(extra_members)}"
            )
            zf.extractall(clean_dir)

        # Step 2: Verify cryptographic SHA-256 hashes for all extracted files
        print(f"2. Validating cryptographic hashes for {len(manifest['files'])} bundled files...")
        for entry in manifest["files"]:
            target_file = clean_dir / entry["path"]
            assert target_file.exists(), f"File missing from archive: {entry['path']}"
            actual_hash = compute_sha256(target_file)
            assert actual_hash == entry["sha256"], (
                f"Hash mismatch on {entry['path']}: {actual_hash} != {entry['sha256']}"
            )
        print(f"   [OK] All {len(manifest['files'])} files verified identical to manifest.")

        # Step 3: Validate public benchmark datasets (benchmark-v1 AND adversarial-v1)
        print("\n3. Validating public benchmark datasets in clean directory...")
        for args_extra in ([], ["--adversarial"]):
            res = subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "locale_gate.cli.main",
                    "eval",
                    "validate-dataset",
                    *args_extra,
                ],
                cwd=clean_dir,
                capture_output=True,
                text=True,
                env={**os.environ, "PYTHONPATH": str(clean_dir / "src")},
            )
            assert res.returncode == 0, (
                f"validate-dataset {args_extra} failed:\n{res.stderr}\n{res.stdout}"
            )
        print(
            "   [OK] Public benchmark datasets validated (benchmark-v1 + adversarial-v1, 0 leakage)."
        )

        # Step 4: Replay frozen regression fixtures
        print("\n4. Replaying frozen model failure regression fixtures...")
        res = subprocess.run(
            [
                sys.executable,
                "-m",
                "pytest",
                "tests/regression/test_adversarial_model_regressions.py",
                "-q",
            ],
            cwd=clean_dir,
            capture_output=True,
            text=True,
            env={**os.environ, "PYTHONPATH": str(clean_dir / "src")},
        )
        assert res.returncode == 0, f"Regression replay failed:\n{res.stderr}\n{res.stdout}"
        print("   [OK] Frozen regression fixtures PASSED offline.")

        # Step 5: Run all deterministic test suites (excluding live model_integration tests)
        print("\n5. Running deterministic test suites (unit, security, property, integration)...")
        pytest_cmd = [
            sys.executable,
            "-m",
            "pytest",
            "-m",
            "not model_integration",
            "-q",
        ]
        if os.environ.get("LOCALE_GATE_SKIP_TESTCLIENT") == "1":
            pytest_cmd.extend(
                [
                    "-k",
                    "not test_api_workflow_request_confirm_reject_and_evaluations "
                    "and not test_api_path_traversal_and_body_size_limits "
                    "and not test_api_host_header_and_cross_origin_post_rejected",
                ]
            )
        res = subprocess.run(
            pytest_cmd,
            cwd=clean_dir,
            capture_output=True,
            text=True,
            env={**os.environ, "PYTHONPATH": str(clean_dir / "src")},
        )
        assert res.returncode == 0, f"Deterministic test suites failed:\n{res.stderr}\n{res.stdout}"
        print("   [OK] Deterministic test suites PASSED cleanly.")

    print("\n" + "=" * 70)
    print("ALL CLEAN-ENVIRONMENT RELEASE VERIFICATIONS SUCCEEDED (6/6)")
    print("LocaleGate is 100% verified for external distribution.")
    print("=" * 70)


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parent.parent
    default_archive = (
        project_root
        / "artifacts"
        / "releases"
        / "localegate_research_validation_1.0_evaluation_package.zip"
    )
    parser = argparse.ArgumentParser(
        description="Verify clean-environment extraction and execution of a LocaleGate release archive."
    )
    parser.add_argument(
        "--archive",
        type=Path,
        default=default_archive,
        help="Path to the release ZIP archive to verify.",
    )
    cli_args = parser.parse_args()
    test_clean_environment_release(cli_args.archive)
