"""
What the deployed environments hand the API.

`session_secret_or_fail` falls back to a known default while developing, and
the development server is a `development` environment — so on that machine the
refusal never fires and the fallback is what signs the tokens. The default is
in a public repository. These tests read the deployment files and insist that
no environment reaches the API without a secret of its own.
"""

import os
import re
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

from app.config import DEVELOPMENT_SECRET

REPOSITORY = Path(__file__).resolve().parents[2]
DEPLOY = REPOSITORY / "deploy"
WORKFLOWS = REPOSITORY / ".github" / "workflows"

COMPOSES = sorted(DEPLOY.glob("docker-compose.*.yml"))

DEPLOYMENTS = {"deploy-dev.yml": "dev", "deploy-producao.yml": "producao"}


def _backend_environment(compose: Path) -> dict[str, str]:
    written = yaml.safe_load(compose.read_text(encoding="utf-8"))
    return written["services"]["backend"]["environment"]


def test_there_is_a_compose_for_each_environment() -> None:
    """Guards the tests below: a glob that matches nothing asserts nothing."""
    assert {compose.name for compose in COMPOSES} == {
        "docker-compose.dev.yml",
        "docker-compose.prod.yml",
    }


def test_every_deployed_environment_is_handed_a_session_secret() -> None:
    for compose in COMPOSES:
        assert "SESSION_SECRET" in _backend_environment(compose), compose.name


def test_a_missing_secret_stops_the_release_instead_of_defaulting() -> None:
    """
    `${SESSION_SECRET:?...}` refuses to start the container. A default would
    hand every environment the same key, which is the thing being prevented —
    and `:-` is one character away from `:?`.
    """
    for compose in COMPOSES:
        written = _backend_environment(compose)["SESSION_SECRET"]

        assert re.fullmatch(r"\$\{SESSION_SECRET:\?.+\}", written), (
            f"{compose.name} accepts a missing secret: {written}"
        )


def _jobs(workflow: str) -> dict[str, Any]:
    written = yaml.safe_load((WORKFLOWS / workflow).read_text(encoding="utf-8"))
    return dict(written["jobs"])


def test_there_is_a_deploy_workflow_for_each_server() -> None:
    """Guards the tests below: a name that does not exist asserts nothing."""
    assert {path.name for path in WORKFLOWS.glob("deploy-*.yml")} == set(DEPLOYMENTS)


def test_production_bounds_what_the_database_may_take_from_the_server() -> None:
    """
    The production server holds the whole product and several other projects in
    7.75 GiB. An unbounded PostgreSQL there is one bad query away from having
    the kernel choose which of them dies.

    The bound belongs in the compose because that is what a release reapplies.
    It was set with `docker update` on the running container instead, where it
    is invisible to anyone reading the repository and is dropped the first time
    the container is recreated — which every image change does.

    Four gibibytes is what the capacity measurement of 22/11/2026 chose: the
    same throughput as eight, and the cache hit rate still above ninety per
    cent. Everything above it buys nothing and is taken from the backend, which
    needs to hold an embedding model.
    """
    written = yaml.safe_load(
        (DEPLOY / "docker-compose.prod.yml").read_text(encoding="utf-8")
    )

    assert written["services"]["postgres"]["mem_limit"] == "${POSTGRES_MEMORY:-4g}"


def test_the_release_applies_the_schemas_to_a_database_that_already_exists() -> None:
    """
    The compose files mount every schema into `docker-entrypoint-initdb.d`, and
    PostgreSQL runs that directory only when the data directory is empty. Both
    servers hold a database with data in it, so a schema added later arrives on
    disk and is never applied: the code that needs its table deploys, the table
    is missing, and the only sign is whatever the feature does when it fails.

    `app.owner migrar` applies them all and is idempotent by construction, so
    running it on every release is how a schema added after a server was built
    reaches that server.
    """
    written = (DEPLOY / "release.sh").read_text(encoding="utf-8")

    assert "python -m app.owner migrar" in written


def test_the_production_release_is_recorded_against_its_environment() -> None:
    """
    The release keeps `environment: producao`, which is what gives the server a
    deployment history and a place to turn required reviewers back on without
    touching this file.

    It is safe to keep only because the environment no longer decides who may
    deploy. GitHub checks a deployment-branch rule against `github.ref`, and in
    a `workflow_run` context that is the default branch rather than the branch
    whose checks passed: a rule admitting only `producao` refused every
    automatic release in three seconds, with no step run and nothing in the log
    to say why. That rule is set to admit any branch, and the branch is decided
    by the condition the test below reads — in the repository, where a change to
    it is reviewed, rather than in a settings page nobody opens.
    """
    assert _jobs("deploy-producao.yml")["release"]["environment"] == "producao"


@pytest.mark.parametrize(("workflow", "branch"), sorted(DEPLOYMENTS.items()))
def test_every_deploy_job_deploys_only_its_own_branch(
    workflow: str, branch: str
) -> None:
    """
    Every job states the branch, the conclusion, the event and the repository.

    The condition is repeated on each job rather than inherited through
    `needs`, and all four parts are needed: the `workflow_run` filter says
    nothing about a `workflow_dispatch`, which may be started from any ref, and
    a CI run on a pull request from a fork completes exactly as a push does —
    so a fork branch named like the deployed one would otherwise be released.
    """
    jobs = _jobs(workflow)

    assert jobs, workflow

    for name, job in jobs.items():
        condition = job.get("if", "")
        where = f"{workflow}:{name}"

        assert f"github.ref_name == '{branch}'" in condition, where
        assert f"github.event.workflow_run.head_branch == '{branch}'" in condition, (
            where
        )
        assert "github.event.workflow_run.conclusion == 'success'" in condition, where
        assert "github.event.workflow_run.event == 'push'" in condition, where
        assert (
            "github.event.workflow_run.head_repository.full_name == github.repository"
            in condition
        ), where


@pytest.mark.parametrize("workflow", sorted(DEPLOYMENTS))
def test_a_deploy_checks_out_the_commit_whose_checks_passed(workflow: str) -> None:
    """
    `github.sha` is the default branch's head in a `workflow_run` context.

    Deploying it would release whatever is on the default branch instead of
    what was pushed and checked, which is the same confusion that refused the
    production release — read from the other side.
    """
    text = (WORKFLOWS / workflow).read_text(encoding="utf-8")

    assert "REVISION: ${{ github.event.workflow_run.head_sha || github.sha }}" in text

    for name, job in _jobs(workflow).items():
        for step in job["steps"]:
            if str(step.get("uses", "")).startswith("actions/checkout"):
                assert step["with"]["ref"] == "${{ env.REVISION }}", (
                    f"{workflow}:{name}"
                )


MODEL_LOAD_SECONDS = 90


def _release_script() -> str:
    return (DEPLOY / "release.sh").read_text(encoding="utf-8")


def _number(name: str, script: str) -> int:
    found = re.search(rf"^{name}=(\d+)$", script, re.MULTILINE)
    assert found is not None, f"{name} is not set in release.sh"
    return int(found.group(1))


def test_the_health_window_outlasts_the_slowest_honest_start() -> None:
    """
    The API answers once the embedding model is loaded, which takes about 90s.

    A window narrower than that fails a release the machine completes moments
    later — which is what happened on 2026-12-03, when the workflow gave up ten
    seconds before the containers reported healthy.
    """
    script = _release_script()
    window = _number("HEALTH_ATTEMPTS", script) * _number("HEALTH_DELAY", script)

    assert window >= MODEL_LOAD_SECONDS * 1.5


def test_the_failure_says_how_long_it_actually_waited() -> None:
    """
    The number in the message is computed, not typed.

    It was typed before, and widening the loop left the message quoting a
    window nobody waited: whoever read the log went looking for a sixty-second
    failure that never happened.
    """
    script = _release_script()

    assert "did not answer within $((HEALTH_ATTEMPTS * HEALTH_DELAY))s" in script


def _env_after_release(tmp_path: Path, existing: str | None) -> str:
    """
    Run the part of `release.sh` that prepares the environment file, with the
    machine's own commands stubbed. Reading the script would only say that the
    words are in it; running it says what the server ends up holding.
    """
    script = (DEPLOY / "release.sh").read_text(encoding="utf-8")
    prepares = script[: script.index("set -a")]

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "tailscale").write_text("#!/bin/sh\necho 100.0.0.1\n", encoding="utf-8")
    (bin_dir / "tailscale").chmod(0o755)

    work = tmp_path / "deploy"
    work.mkdir()
    (work / "release.sh").write_text(prepares, encoding="utf-8")

    if existing is not None:
        (work / ".env").write_text(existing, encoding="utf-8")

    subprocess.run(
        ["bash", str(work / "release.sh")],
        check=True,
        env={**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"},
    )

    return (work / ".env").read_text(encoding="utf-8")


def _secret_in(env_file: str) -> str:
    written = dict(line.split("=", 1) for line in env_file.splitlines() if "=" in line)
    return written.get("SESSION_SECRET", "")


def test_a_new_server_is_given_a_secret(tmp_path: Path) -> None:
    secret = _secret_in(_env_after_release(tmp_path, existing=None))

    assert len(secret) >= 32
    assert secret != DEVELOPMENT_SECRET


def test_a_server_deployed_before_accounts_is_given_one_too(tmp_path: Path) -> None:
    """
    The environments already running were created before accounts existed, so
    their file has no secret in it. Without this the upgrade would stop at the
    compose check instead of starting.
    """
    before = "POSTGRES_PASSWORD=kept\nBACKEND_BIND=100.0.0.1\nFRONTEND_BIND=100.0.0.1\n"

    after = _env_after_release(tmp_path, existing=before)

    assert len(_secret_in(after)) >= 32
    assert "POSTGRES_PASSWORD=kept" in after


def test_the_secret_is_not_minted_twice(tmp_path: Path) -> None:
    """
    A second release must not replace it: a new key invalidates every token in
    flight, signing everyone out on a deployment that changed nothing for them.
    """
    before = "POSTGRES_PASSWORD=kept\nSESSION_SECRET=ja-existe\nBACKEND_BIND=100.0.0.1\nFRONTEND_BIND=100.0.0.1\n"

    assert _secret_in(_env_after_release(tmp_path, existing=before)) == "ja-existe"


def test_no_deployment_file_carries_the_development_secret() -> None:
    for path in sorted(DEPLOY.iterdir()):
        if path.is_file():
            assert DEVELOPMENT_SECRET not in path.read_text(encoding="utf-8"), path.name
