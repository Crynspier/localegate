"""Package LocaleGate Research Validation 1.0 artifacts for external evaluation.

Bundles public benchmark datasets, prompts, manifests, evaluation runs, analysis tables,
and reproducibility documentation into a clean, audited, distributable ZIP archive.

Safety & Provenance Protections (Reviewer Directive):
1. Benchmark Hygiene: data/adversarial-v2 cases.jsonl is un-tracked from git and excluded by default
   from release archives to prevent training corpus contamination; future held-out evaluations use adversarial-v3.
2. Content Audit: verifies zero local user paths (C:\\Users), zero secrets (.env), zero
   temporary SQLite databases, zero model binary weights (*.gguf), and zero cache files.
3. Cryptographic Provenance: records Git commit SHA, working tree cleanliness, Python
   lockfile SHA-256, Node lockfile SHA-256, SQLite runtime version, and individual file hashes.
4. Verification Checksum: generates SHA-256 checksum file (SHA256SUMS.txt) for the finished ZIP.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import re
import sqlite3
import subprocess
import sys
import tomllib
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


def _read_project_version(project_root: Path) -> str:
    pyproject_path = project_root / "pyproject.toml"
    with open(pyproject_path, "rb") as f:
        data = tomllib.load(f)
    version = data.get("project", {}).get("version")
    if not isinstance(version, str) or not version:
        raise ValueError(f"Could not read project.version from {pyproject_path}")
    return version


def _compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest().lower()


def _get_git_provenance(project_root: Path) -> dict[str, Any]:
    """Extract Git commit SHA and working tree cleanliness."""
    try:
        commit_sha = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=project_root, text=True, stderr=subprocess.DEVNULL
        ).strip()
    except Exception:
        commit_sha = "UNCOMMITTED_OR_INITIAL_CHECKOUT"

    try:
        status_out = subprocess.check_output(
            ["git", "status", "--porcelain"], cwd=project_root, text=True, stderr=subprocess.DEVNULL
        ).strip()
        is_clean = len(status_out) == 0
    except Exception:
        is_clean = False

    return {
        "git_commit_sha": commit_sha,
        "git_working_tree_clean": is_clean,
    }


def audit_file_content(path: Path) -> None:
    """Audit file against unintended local paths, credentials, or binaries."""
    # Forbidden extensions
    forbidden_extensions = {
        ".sqlite",
        ".sqlite3",
        ".db",
        ".log",
        ".gguf",
        ".bin",
        ".pt",
        ".pth",
        ".pyc",
    }
    if path.suffix.lower() in forbidden_extensions:
        raise ValueError(f"Prohibited file type {path.suffix} detected: {path}")

    # Check text files for leaked local Windows user paths, sealed test data, and secrets
    sealed_leakage_markers = [
        "ADV2-HR-",
        "ADV2-US-",
        "ADV2-GB-",
        "synthetic_adversarial_v2_authored",
    ]
    secret_patterns = [
        re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"),
        re.compile(
            r"(?:api[_-]?key|auth[_-]?token|secret[_-]?key)\s*[:=]\s*['\"][0-9a-zA-Z\-_]{20,}['\"]",
            re.IGNORECASE,
        ),
        re.compile(r"ghp_[0-9a-zA-Z]{36}"),
        re.compile(r"github_pat_[0-9a-zA-Z_]{82}"),
        re.compile(r"xox[baprs]-[0-9a-zA-Z]{10,48}"),
    ]
    text_extensions = {".json", ".jsonl", ".md", ".txt", ".csv", ".py", ".yml", ".yaml", ".ps1"}
    home_path_re = re.compile(
        r"(?:[A-Za-z]:[/\\]Users[/\\](?!<)[A-Za-z0-9._-]+|/(?:Users|home)/(?!<)[A-Za-z0-9._-]+/)"
    )
    if path.suffix.lower() in text_extensions and path.stat().st_size < 10_000_000:
        content = path.read_text(encoding="utf-8", errors="replace")
        is_packager_or_verifier = path.name in {
            "package_evaluation_release.py",
            "verify_clean_release_archive.py",
        }
        # 1. Prohibit raw home directories like C:\Users\<user>, /Users/<user>/, /home/<user>/
        if not is_packager_or_verifier and home_path_re.search(content):
            raise ValueError(f"Leaked local home path detected in {path}")

        # 2. Check for indirect sealed-dataset leakage in public/derived files
        is_sealed_doc = "data/adversarial-v2" in path.as_posix() or is_packager_or_verifier
        if not is_sealed_doc:
            for marker in sealed_leakage_markers:
                if marker in content:
                    raise ValueError(
                        f"Indirect sealed dataset leakage ({marker}) detected in {path}"
                    )

        # 3. Secret and credential scanner
        if not is_packager_or_verifier:
            for pattern in secret_patterns:
                if pattern.search(content):
                    raise ValueError(
                        f"Potential secret pattern detected in {path}: {pattern.pattern}"
                    )


def create_evaluation_package(
    output_zip_path: Path,
    include_adversarial_v2_cases: bool = False,
) -> Path:
    """Create a self-contained, audited ZIP archive for external technical reviewers."""
    project_root = Path(__file__).resolve().parent.parent
    print("=" * 70)
    print("LocaleGate Research Validation 1.0 — External Evaluation Packager")
    print(f"Target archive: {output_zip_path}")
    print(
        f"Adversarial-v2 cases inclusion: {'INCLUDED (cases.jsonl bundled)' if include_adversarial_v2_cases else 'OMITTED (manifest and data card bundled; cases unbundled for lightweight release)'}"
    )
    print("=" * 70)

    files_to_bundle: list[tuple[Path, str]] = []

    # 1. Benchmark Datasets
    # Public 600-case Primary Benchmark (benchmark-v1)
    for p in (project_root / "data" / "benchmark-v1").glob("*.*"):
        files_to_bundle.append((p, f"data/benchmark-v1/{p.name}"))

    # Public 60-case Adversarial Benchmark (adversarial-v1)
    for p in (project_root / "data" / "adversarial-v1").glob("*.*"):
        files_to_bundle.append((p, f"data/adversarial-v1/{p.name}"))

    # Publicly Disclosed 30-case Adversarial Benchmark v2 (adversarial-v2)
    # Always include documentation and manifest; cases.jsonl ONLY if requested
    adv_v2_dir = project_root / "data" / "adversarial-v2"
    if adv_v2_dir.exists():
        files_to_bundle.append((adv_v2_dir / "data-card.md", "data/adversarial-v2/data-card.md"))
        files_to_bundle.append((adv_v2_dir / "manifest.json", "data/adversarial-v2/manifest.json"))
        if include_adversarial_v2_cases:
            files_to_bundle.append((adv_v2_dir / "cases.jsonl", "data/adversarial-v2/cases.jsonl"))

    # 2. Prompts
    for p in (project_root / "prompts").glob("*.txt"):
        files_to_bundle.append((p, f"prompts/{p.name}"))

    # 3. Documentation & Reports
    docs_to_include = [
        "docs/research-report.md",
        "docs/reproducibility.md",
        "docs/evaluation-methodology.md",
        "docs/concurrency-stress-report.md",
        "docs/threat-model.md",
        "docs/architecture.md",
        "docs/parser-rules.md",
        "docs/locale-rules.md",
        "docs/dataset-card.md",
        "docs/api-reference.md",
        "docs/model-setup-windows.md",
        "README.md",
        "SECURITY.md",
        "CONTRIBUTING.md",
        "LICENSE",
        "pyproject.toml",
    ]
    for doc in docs_to_include:
        dp = project_root / doc
        if dp.exists():
            files_to_bundle.append((dp, doc))

    # 4. Manifests & Reconciliation Analysis
    for p in (project_root / "artifacts" / "analysis").glob("*.*"):
        if p.suffix.lower() in (".csv", ".json", ".md"):
            files_to_bundle.append((p, f"artifacts/analysis/{p.name}"))

    # 5. Curated Evaluation Runs
    eval_dir = project_root / "artifacts" / "evaluations"
    for p in eval_dir.glob("*.json"):
        files_to_bundle.append((p, f"artifacts/evaluations/{p.name}"))
    for run_folder in eval_dir.iterdir():
        if run_folder.is_dir():
            for p in run_folder.glob("*.json"):
                files_to_bundle.append((p, f"artifacts/evaluations/{run_folder.name}/{p.name}"))
            for p in run_folder.glob("*.md"):
                files_to_bundle.append((p, f"artifacts/evaluations/{run_folder.name}/{p.name}"))
            for p in run_folder.glob("*.jsonl"):
                files_to_bundle.append((p, f"artifacts/evaluations/{run_folder.name}/{p.name}"))

    # 6. Source Code, Tests, Scripts, and Reproducible Lockfiles
    # Enables an external researcher to unpackage into a clean directory and immediately execute:
    # uv sync --locked && uv run locale-gate eval validate-dataset && uv run pytest tests/regression/test_adversarial_model_regressions.py
    if (project_root / ".gitattributes").exists():
        files_to_bundle.append((project_root / ".gitattributes", ".gitattributes"))
    if (project_root / "uv.lock").exists():
        files_to_bundle.append((project_root / "uv.lock", "uv.lock"))
    web_root = project_root / "web"
    if web_root.is_dir():
        for web_file in (
            "package.json",
            "package-lock.json",
            "index.html",
            "vite.config.ts",
            "tsconfig.json",
            "eslint.config.js",
        ):
            wp = web_root / web_file
            if wp.is_file():
                files_to_bundle.append((wp, f"web/{web_file}"))
        for subdir in ("src", "tests"):
            subpath = web_root / subdir
            if subpath.is_dir():
                for p in subpath.rglob("*"):
                    if p.is_file() and p.suffix.lower() in {".ts", ".tsx", ".css", ".js", ".json"}:
                        rel_posix = p.relative_to(project_root).as_posix()
                        files_to_bundle.append((p, rel_posix))

    for p in (project_root / "src").rglob("*.py"):
        rel_posix = p.relative_to(project_root).as_posix()
        files_to_bundle.append((p, rel_posix))
    py_typed = project_root / "src" / "locale_gate" / "py.typed"
    if py_typed.exists():
        files_to_bundle.append((py_typed, "src/locale_gate/py.typed"))

    for p in (project_root / "tests").rglob("*.py"):
        rel_posix = p.relative_to(project_root).as_posix()
        files_to_bundle.append((p, rel_posix))

    for p in (project_root / "scripts").glob("*.py"):
        rel_posix = p.relative_to(project_root).as_posix()
        files_to_bundle.append((p, rel_posix))
    for p in (project_root / "scripts").glob("*.ps1"):
        rel_posix = p.relative_to(project_root).as_posix()
        files_to_bundle.append((p, rel_posix))

    # Audit all files before packaging
    print("\nAuditing candidate files against path leakage and forbidden binaries...")
    for src_path, _arc_name in files_to_bundle:
        if not src_path.exists():
            continue
        audit_file_content(src_path)
    print(f"Audit passed: {len(files_to_bundle)} files verified clean.")

    # Source code and environment provenance
    git_prov = _get_git_provenance(project_root)
    uv_lock = project_root / "uv.lock"
    pkg_lock = project_root / "web" / "package-lock.json"

    file_manifest_entries: list[dict[str, Any]] = []
    for src_path, arc_name in sorted(files_to_bundle, key=lambda x: x[1]):
        if src_path.exists():
            file_manifest_entries.append(
                {
                    "path": arc_name,
                    "size_bytes": src_path.stat().st_size,
                    "sha256": _compute_sha256(src_path),
                }
            )

    eval_env_file = (
        project_root
        / "artifacts"
        / "evaluations"
        / "eval_adversarial_20261104T105609Z_2a101b"
        / "environment.json"
    )
    if eval_env_file.is_file():
        recorded_env = json.loads(eval_env_file.read_text(encoding="utf-8"))
        eval_environment: dict[str, Any] = {
            "source_artifact": "artifacts/evaluations/eval_adversarial_20261104T105609Z_2a101b/environment.json",
            "os_platform": recorded_env.get("os", platform.platform()),
            "python_version": str(recorded_env.get("python_version", sys.version)).split()[0],
            "llama_cpp_version": recorded_env.get("llama_cpp_version"),
            "execution_scope": "Local loopback (127.0.0.1) only",
        }
    else:
        eval_environment = {
            "source_artifact": None,
            "os_platform": platform.platform(),
            "python_version": sys.version.split()[0],
            "sqlite_version": sqlite3.sqlite_version,
            "execution_scope": "Local loopback (127.0.0.1) only",
        }

    archive_manifest = {
        "package_name": "localegate_research_validation_1.0_evaluation_package",
        "created_at_utc": datetime.now(UTC).isoformat(),
        "project_version": _read_project_version(project_root),
        "git_provenance": git_prov,
        "packaging_environment": {
            "os_platform": platform.platform(),
            "python_version": sys.version.split()[0],
            "sqlite_version": sqlite3.sqlite_version,
            "python_lockfile_sha256": _compute_sha256(uv_lock) if uv_lock.exists() else None,
            "frontend_lockfile_sha256": _compute_sha256(pkg_lock) if pkg_lock.exists() else None,
        },
        "evaluation_environment": eval_environment,
        "dataset_disclosure_policy": {
            "public_datasets": [
                "data/benchmark-v1 (600 cases)",
                "data/adversarial-v1 (60 cases)",
                "data/adversarial-v2 (30 cases, publicly disclosed challenge dataset)",
            ],
            "disclosed_challenge_dataset": "data/adversarial-v2 (30 cases)",
            "future_sealed_benchmark": "adversarial-v3 (unreleased external challenge suite)",
            "cases_included_in_bundle": include_adversarial_v2_cases,
            "status_note": (
                "adversarial-v2 was reclassified from sealed to publicly disclosed following repository exposure. "
                "Its cases.jsonl is un-tracked from git and omitted by default from minimal evaluation bundles to keep distribution lightweight. "
                "Future held-out evaluations will be conducted on an independently held adversarial-v3 benchmark suite."
                if not include_adversarial_v2_cases
                else "adversarial-v2 cases.jsonl was explicitly included in this bundle."
            ),
        },
        "files_count": len(file_manifest_entries),
        "files": file_manifest_entries,
    }

    output_zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for src_path, arc_name in files_to_bundle:
            if src_path.exists():
                zf.write(src_path, arc_name)
        # Write internal manifest into root of ZIP
        zf.writestr("archive_manifest.json", json.dumps(archive_manifest, indent=2))

    zip_sha256 = _compute_sha256(output_zip_path)
    zip_size = output_zip_path.stat().st_size

    # Write external checksum file alongside zip
    checksum_path = output_zip_path.parent / "SHA256SUMS.txt"
    with open(checksum_path, "w", encoding="utf-8") as f:
        f.write(f"{zip_sha256}  {output_zip_path.name}\n")

    # Write external archive manifest alongside zip
    ext_manifest_path = output_zip_path.parent / "archive_manifest.json"
    with open(ext_manifest_path, "w", encoding="utf-8") as f:
        json.dump(archive_manifest, f, indent=2)

    print(f"\nSuccessfully created evaluation package: {output_zip_path}")
    print(f"Archive byte size: {zip_size:,} bytes")
    print(f"Archive SHA-256:   {zip_sha256}")
    print(f"Checksum file:     {checksum_path}")
    print(f"Manifest file:     {ext_manifest_path}")

    return output_zip_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Package LocaleGate evaluation artifacts.")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(
            "artifacts/releases/localegate_research_validation_1.0_evaluation_package.zip"
        ),
        help="Output ZIP path",
    )
    parser.add_argument(
        "--include-adversarial-v2-cases",
        action="store_true",
        default=False,
        help="Include adversarial-v2 challenge cases (data/adversarial-v2/cases.jsonl). Default: False.",
    )
    args = parser.parse_args()
    create_evaluation_package(
        args.output, include_adversarial_v2_cases=args.include_adversarial_v2_cases
    )
