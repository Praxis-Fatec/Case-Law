"""
What is billed, what is not, and what billing may never do to a request.

The contract is billed by consumption, so these rows are the invoice. Three
things are therefore worth more than the rest of this suite put together: that
a billable operation is recorded exactly once, that an operation nobody got the
benefit of is not recorded at all, and that a billing table nobody can write to
does not stop a customer from working.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from inspect import signature
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo

import psycopg
import pytest
from fastapi import BackgroundTasks, Request
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from psycopg.rows import DictRow

from app import accounts, agente, metering, sessions
from app.api import exports
from app.config import settings
from app.db import get_connection, get_own_connection
from app.main import app
from app.tese import Lida
from tests.conftest import needs_database
from tests.test_courts import decide, register
from tests.test_export_document import dataset

pytestmark = needs_database

SENHA = "Uma senha bem longa 1"
ZONE = ZoneInfo("America/Sao_Paulo")
SCHEMA_FILE = Path(__file__).resolve().parents[1] / "app" / "medicao.sql"

SEARCH = "/decisions"
EXPORT = "/exports/pdf"

DECISION = "900001"
SOURCE = "stj-teste"
THESIS = f"/decisions/{SOURCE}/{DECISION}/thesis"
QUOTE = f"CIVIL. Dano moral configurado. Decisão {DECISION}."


@pytest.fixture
def db(db_rolled_back: psycopg.Connection[DictRow]) -> psycopg.Connection[DictRow]:
    db_rolled_back.execute("DELETE FROM core.decisao")
    register(db_rolled_back, "STJ")
    decide(db_rolled_back, "STJ", DECISION)
    return db_rolled_back


@pytest.fixture
def client(
    db: psycopg.Connection[DictRow], monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    """
    A client whose billing writes land in the test's own transaction.

    The write asks the pool for a connection of its own, which is the whole
    point of it: nothing it does touches the connection the request used, and
    it runs once that request has already been answered. Here the pool is
    closed, so what it is lent is this transaction — and the rows it writes roll
    back with everything else the test did.
    """

    @contextmanager
    def lending() -> Iterator[psycopg.Connection[DictRow]]:
        yield db

    monkeypatch.setattr(metering, "connection", lending)
    app.dependency_overrides[get_connection] = lambda: db
    app.dependency_overrides[get_own_connection] = lambda: db
    yield TestClient(app, raise_server_exceptions=False)
    app.dependency_overrides.clear()


def person(
    db: psycopg.Connection[DictRow],
    nome: str = "Ana Almeida Costa",
    email: str = "ana@almeidacosta.com.br",
    papel: Literal["usuario", "gerente"] = "gerente",
    gerente: str | None = None,
) -> dict[str, Any]:
    return accounts.create(
        db, nome=nome, email=email, senha=SENHA, papel=papel, gerente=gerente
    )


def header(who: dict[str, Any]) -> dict[str, str]:
    token, _ = sessions.issue(who)
    return {"Authorization": f"Bearer {token}"}


def events(db: psycopg.Connection[DictRow]) -> list[DictRow]:
    return db.execute(
        "SELECT usuario_id, tipo, unidades, duracao_ms, detalhe"
        " FROM medicao.evento ORDER BY ocorrido_em, tipo"
    ).fetchall()


def record(
    db: psycopg.Connection[DictRow],
    who: dict[str, Any],
    tipo: str,
    units: float,
    when: datetime,
) -> None:
    db.execute(
        "INSERT INTO medicao.evento"
        " (usuario_id, tipo, unidades, duracao_ms, ocorrido_em)"
        " VALUES (%s, %s, %s, 1, %s)",
        (who["id"], tipo, units, when),
    )


def _api_routes(router: Any) -> Iterator[APIRoute]:
    """
    Every route of the application, through the wrappers `include_router` adds.

    `app.routes` does not hold them directly: each inclusion is wrapped, and the
    router that was included hangs off the wrapper. Reading only the top level
    finds nothing and a test written against it passes by finding nothing at
    all — which is the one way this test could fail to do its job.
    """
    for route in getattr(router, "routes", []):
        if isinstance(route, APIRoute):
            yield route

        included = getattr(route, "original_router", None)

        if included is not None:
            yield from _api_routes(included)


def billable_routes() -> dict[str, str]:
    """Every route that declares the metering dependency, and what it bills."""
    found: dict[str, str] = {}

    for route in _api_routes(app):
        for dependency in route.dependant.dependencies:
            if isinstance(dependency.call, metering.Metered):
                found[f"{min(route.methods or {'GET'})} {route.path}"] = (
                    dependency.call.kind
                )

    return found


def test_the_routes_can_be_read_at_all() -> None:
    """Guards the test below: finding no route would make it assert nothing."""
    assert len(list(_api_routes(app))) > 30


def test_the_billable_surface_is_exactly_the_three_priced_operations() -> None:
    """
    The answer to "what does the firm pay for" is the routes that say so.

    This is why the recording is a dependency named on each route instead of a
    middleware over all of them: a middleware would meter everything and the
    billable surface would live in whatever list it skipped. If a route is
    added to this dictionary, somebody priced it on purpose.
    """
    assert billable_routes() == {
        "GET /decisions": "busca",
        "POST /exports/pdf": "exportacao",
        "POST /decisions/{source}/{identifier}/thesis": "tese",
    }


def _asking(path: str = SEARCH) -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": path,
            "headers": [],
            "query_string": b"",
        }
    )


def test_the_write_is_background_work_and_is_never_run_inline() -> None:
    """
    A search already takes about a second. Metering may not add to it.

    The dependency measures and registers; it writes nothing while the reader
    is waiting. Starlette runs background work once the response has been sent,
    so the row costs the request nothing — and if this ever becomes an inline
    write, it is this assertion that says so rather than a latency graph three
    weeks later.
    """
    background = BackgroundTasks()

    measurement = metering.Metered("busca")(_asking(), background)

    assert [task.func for task in background.tasks] == [measurement.write]


def test_the_dependency_asks_for_nothing_that_costs_a_query() -> None:
    """
    Two parameters, and neither is a database connection.

    The gate has already read the account from the table on this request, so
    reading it again to find out who to bill would add a query to the thing
    being measured. The id comes off the signed token instead.
    """
    taken = signature(metering.Metered("busca").__call__).parameters

    assert [parameter.annotation for parameter in taken.values()] == [
        Request,
        BackgroundTasks,
    ]


def test_a_search_records_one_event_weighted_by_the_setting(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "usage_search_units", 2.5)
    who = person(db)

    response = client.get(SEARCH, params={"q": "dano moral"}, headers=header(who))

    assert response.status_code == 200, response.text
    recorded = events(db)
    assert len(recorded) == 1
    assert recorded[0]["tipo"] == "busca"
    assert float(recorded[0]["unidades"]) == 2.5
    assert str(recorded[0]["usuario_id"]) == str(who["id"])
    assert recorded[0]["detalhe"] == {"rota": SEARCH}
    assert recorded[0]["duracao_ms"] >= 0


def test_two_searches_are_two_events(
    client: TestClient, db: psycopg.Connection[DictRow]
) -> None:
    """Billed per operation: paging is free, searching again is not."""
    who = person(db)

    for _ in range(2):
        assert (
            client.get(
                SEARCH, params={"q": "dano moral"}, headers=header(who)
            ).status_code
            == 200
        )

    assert [row["tipo"] for row in events(db)] == ["busca", "busca"]


@pytest.mark.parametrize(
    ("params", "status"),
    [
        ({"q": "dano moral", "date_from": "2026-12-31", "date_to": "2026-01-01"}, 400),
        ({"q": "a"}, 422),
    ],
)
def test_a_search_that_failed_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    params: dict[str, str],
    status: int,
) -> None:
    """
    A refusal the route raised never reaches the write.

    Nothing in the metering code decides this: FastAPI builds the error
    response elsewhere, and that response carries none of this request's
    background work. The test is here because that is a framework guarantee
    this design leans its whole "only successful requests are billed" on.
    """
    who = person(db)

    response = client.get(SEARCH, params=params, headers=header(who))

    assert response.status_code == status
    assert events(db) == []


def test_a_search_that_broke_the_server_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken(*_: Any, **__: Any) -> Any:
        raise RuntimeError("the search did not run")

    monkeypatch.setattr("app.api.decisions._narrowing", broken)
    who = person(db)

    response = client.get(SEARCH, params={"q": "dano moral"}, headers=header(who))

    assert response.status_code == 500
    assert events(db) == []


def test_opening_a_decision_is_free(
    client: TestClient, db: psycopg.Connection[DictRow]
) -> None:
    who = person(db)

    response = client.get(f"/decisions/{SOURCE}/{DECISION}", headers=header(who))

    assert response.status_code == 200, response.text
    assert events(db) == []


@pytest.mark.parametrize("route", ["/courts", "/filters", "/indicators/coverage"])
def test_the_free_routes_record_nothing(
    client: TestClient, db: psycopg.Connection[DictRow], route: str
) -> None:
    who = person(db)

    client.get(route, headers=header(who))

    assert events(db) == []


def test_an_export_that_produced_a_document_is_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "usage_export_units", 30.0)
    monkeypatch.setattr(exports, "collect_export", lambda *_, **__: dataset(3))
    monkeypatch.setattr(exports, "render_export_pdf", lambda *_, **__: b"%PDF-1.4")
    who = person(db)

    response = client.post(EXPORT, json={"q": "dano moral"}, headers=header(who))

    assert response.status_code == 200, response.text
    recorded = events(db)
    assert len(recorded) == 1
    assert recorded[0]["tipo"] == "exportacao"
    assert float(recorded[0]["unidades"]) == 30.0
    assert recorded[0]["detalhe"]["decisoes"] == 3


def test_an_export_of_an_empty_cut_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    The route answers this refusal itself rather than raising it, so it is the
    route that has to say the request produced nothing billable.
    """

    def refuse(*_: Any, **__: Any) -> Any:
        raise exports.ExportRefused()

    monkeypatch.setattr(exports, "collect_export", refuse)
    who = person(db)

    response = client.post(EXPORT, json={"q": "inexistente"}, headers=header(who))

    assert response.status_code == 409
    assert events(db) == []


def test_an_export_whose_rendering_failed_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail(*_: Any, **__: Any) -> bytes:
        raise RuntimeError("the renderer stopped")

    monkeypatch.setattr(exports, "collect_export", lambda *_, **__: dataset(3))
    monkeypatch.setattr(exports, "render_export_pdf", fail)
    who = person(db)

    response = client.post(EXPORT, json={"q": "dano moral"}, headers=header(who))

    assert response.status_code == 503
    assert events(db) == []


@pytest.fixture
def with_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "google_api_key", "chave-de-teste")
    monkeypatch.setattr(settings, "gemini_model", "modelo-de-teste")


def answering(monkeypatch: pytest.MonkeyPatch, tokens: dict[str, int]) -> None:
    async def ler(ementa: str) -> agente.Resposta:
        return agente.Resposta(
            lida=Lida(tese="O dano moral está configurado.", trecho=QUOTE),
            tokens=tokens,
        )

    monkeypatch.setattr(agente, "ler", ler)


def test_a_model_call_is_billed_with_the_tokens_google_counted(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    with_a_key: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    The weight is what is invoiced; the tokens are what it can be argued from.

    This is the one operation that is money paid out rather than machine time,
    so the cost driver the call reports is kept beside the charge. A weight
    nobody can check against the bill is a number nobody can defend.
    """
    monkeypatch.setattr(settings, "usage_thesis_units", 7.0)
    answering(monkeypatch, {"prompt": 900, "resposta": 60, "total": 960})
    who = person(db)

    response = client.post(THESIS, headers=header(who))

    assert response.status_code == 200, response.text
    recorded = events(db)
    assert len(recorded) == 1
    assert recorded[0]["tipo"] == "tese"
    assert float(recorded[0]["unidades"]) == 7.0
    assert recorded[0]["detalhe"]["modelo"] == "modelo-de-teste"
    assert recorded[0]["detalhe"]["tokens"] == {
        "prompt": 900,
        "resposta": 60,
        "total": 960,
    }


def test_a_reading_served_from_what_was_already_read_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    with_a_key: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """No call to Google, no money spent, nothing to invoice."""
    answering(monkeypatch, {"prompt": 900, "resposta": 60, "total": 960})
    who = person(db)

    assert client.post(THESIS, headers=header(who)).status_code == 200
    second = client.post(THESIS, headers=header(who))

    assert second.status_code == 200
    assert second.json()["cached"] is True
    assert [row["tipo"] for row in events(db)] == ["tese"]


def test_a_reading_the_model_could_not_be_reached_for_is_not_billed(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    with_a_key: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def ler(ementa: str) -> agente.Resposta:
        raise TimeoutError("the model did not answer")

    monkeypatch.setattr(agente, "ler", ler)
    who = person(db)

    assert client.post(THESIS, headers=header(who)).status_code == 503
    assert events(db) == []


def test_an_unusable_answer_is_billed_because_it_was_paid_for(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    with_a_key: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    The call happened. Google charges for an answer this tool threw away, and
    an invoice that left it out would not reconcile with theirs.
    """

    async def ler(ementa: str) -> agente.Resposta:
        return agente.Resposta(
            lida=Lida(tese="Inventada.", trecho="Passagem que não está na ementa."),
            tokens={"prompt": 900, "resposta": 20, "total": 920},
        )

    monkeypatch.setattr(agente, "ler", ler)
    who = person(db)

    response = client.post(THESIS, headers=header(who))

    assert response.status_code == 200
    assert response.json()["outcome"] == "unverified"
    assert [row["tipo"] for row in events(db)] == ["tese"]


def test_a_failure_to_record_never_reaches_the_reader(
    client: TestClient,
    db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """
    Losing a billing row costs a reconciliation. Failing a paid search because
    the billing table would not take a row costs the customer their work, and
    they did nothing wrong.
    """

    @contextmanager
    def refusing() -> Iterator[psycopg.Connection[DictRow]]:
        raise psycopg.OperationalError("the pool has nothing to lend")
        yield db

    monkeypatch.setattr(metering, "connection", refusing)
    who = person(db)

    with caplog.at_level("ERROR"):
        response = client.get(SEARCH, params={"q": "dano moral"}, headers=header(who))

    assert response.status_code == 200, response.text
    assert response.json()["total"] >= 0
    assert events(db) == []
    assert "could not be recorded for billing" in caplog.text


def test_an_anonymous_request_records_nothing_rather_than_failing(
    client: TestClient, db: psycopg.Connection[DictRow]
) -> None:
    """
    The gate is what refuses a caller with no account, and it is tested where
    it belongs. If one ever reaches here, there is nobody to bill — which is a
    reason to record nothing, never a reason to refuse the search.
    """
    response = client.get(SEARCH, params={"q": "dano moral"})

    assert response.status_code == 200, response.text
    assert events(db) == []


def test_a_recorded_event_can_never_be_changed_or_removed(
    client: TestClient, db: psycopg.Connection[DictRow]
) -> None:
    """
    Append-only, enforced by the database and not by agreement. Deciding after
    the fact what a customer consumed is a commercial conversation, and an
    invoice nobody can reproduce from these rows is worth nothing.
    """
    who = person(db)
    assert (
        client.get(SEARCH, params={"q": "dano moral"}, headers=header(who)).status_code
        == 200
    )

    for statement in (
        "UPDATE medicao.evento SET unidades = 0",
        "DELETE FROM medicao.evento",
    ):
        with (
            db.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.RaiseException, match="append-only"),
        ):
            db.execute(statement)

    assert len(events(db)) == 1


class TestOConsumoDoPeriodo:
    """O que o gerente lê no fim do mês, e quem pode ler."""

    def test_totals_the_period_by_operation_and_by_person(
        self, client: TestClient, db: psycopg.Connection[DictRow]
    ) -> None:
        boss = person(db)
        member = person(
            db,
            nome="Bruno Dias",
            email="bruno@almeidacosta.com.br",
            papel="usuario",
            gerente=boss["id"],
        )
        record(db, boss, "busca", 1.0, datetime(2026, 11, 2, 10, tzinfo=ZONE))
        record(db, boss, "busca", 1.0, datetime(2026, 11, 3, 10, tzinfo=ZONE))
        record(db, boss, "exportacao", 20.0, datetime(2026, 11, 4, 10, tzinfo=ZONE))
        record(db, member, "tese", 5.0, datetime(2026, 11, 5, 10, tzinfo=ZONE))

        response = client.get(
            "/usage", params={"period": "2026-11"}, headers=header(boss)
        )

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["period"] == "2026-11"
        assert body["operations"] == 4
        assert body["units"] == 27.0
        assert body["by_operation"] == [
            {"operation": "busca", "operations": 2, "units": 2.0},
            {"operation": "exportacao", "operations": 1, "units": 20.0},
            {"operation": "tese", "operations": 1, "units": 5.0},
        ]
        assert [(each["name"], each["units"]) for each in body["by_user"]] == [
            ("Ana Almeida Costa", 22.0),
            ("Bruno Dias", 5.0),
        ]
        assert body["by_user"][1]["by_operation"] == [
            {"operation": "tese", "operations": 1, "units": 5.0}
        ]

    def test_an_operation_nobody_ran_is_a_zero_rather_than_a_missing_line(
        self, client: TestClient, db: psycopg.Connection[DictRow]
    ) -> None:
        boss = person(db)
        record(db, boss, "busca", 1.0, datetime(2026, 11, 2, 10, tzinfo=ZONE))

        body = client.get(
            "/usage", params={"period": "2026-11"}, headers=header(boss)
        ).json()

        assert [each["operation"] for each in body["by_operation"]] == [
            "busca",
            "exportacao",
            "tese",
        ]
        assert [each["units"] for each in body["by_operation"]] == [1.0, 0.0, 0.0]

    def test_the_month_is_cut_on_the_firms_own_clock(
        self, client: TestClient, db: psycopg.Connection[DictRow]
    ) -> None:
        """
        A search at nine in the evening on the last day of the month belongs to
        the month the person who ran it was in, not to UTC's.
        """
        boss = person(db)
        record(db, boss, "busca", 1.0, datetime(2026, 11, 30, 21, tzinfo=ZONE))
        record(db, boss, "busca", 1.0, datetime(2026, 12, 1, 0, 1, tzinfo=ZONE))

        november = client.get(
            "/usage", params={"period": "2026-11"}, headers=header(boss)
        ).json()
        december = client.get(
            "/usage", params={"period": "2026-12"}, headers=header(boss)
        ).json()

        assert november["operations"] == 1
        assert december["operations"] == 1

    def test_a_month_with_nothing_in_it_answers_zero(
        self, client: TestClient, db: psycopg.Connection[DictRow]
    ) -> None:
        boss = person(db)

        body = client.get(
            "/usage", params={"period": "2027-07"}, headers=header(boss)
        ).json()

        assert body["operations"] == 0
        assert body["units"] == 0.0
        assert body["by_user"] == []

    def test_only_a_manager_may_read_it(
        self, client: TestClient, db: psycopg.Connection[DictRow]
    ) -> None:
        """
        It names people and says what each of them spent, which is not
        something one analyst needs to know about another.
        """
        boss = person(db)
        member = person(
            db,
            nome="Bruno Dias",
            email="bruno@almeidacosta.com.br",
            papel="usuario",
            gerente=boss["id"],
        )

        refused = client.get(
            "/usage", params={"period": "2026-11"}, headers=header(member)
        )

        assert refused.status_code == 403
        assert refused.json()["detail"] == sessions.NOT_A_MANAGER

    @pytest.mark.parametrize("period", ["2026-13", "2026-00", "202611", "novembro"])
    def test_a_period_that_is_not_a_month_is_refused(
        self, client: TestClient, db: psycopg.Connection[DictRow], period: str
    ) -> None:
        boss = person(db)

        response = client.get("/usage", params={"period": period}, headers=header(boss))

        assert response.status_code == 422


def test_reading_the_consumption_is_itself_free(
    client: TestClient, db: psycopg.Connection[DictRow]
) -> None:
    boss = person(db)

    assert (
        client.get(
            "/usage", params={"period": "2026-11"}, headers=header(boss)
        ).status_code
        == 200
    )
    assert events(db) == []


def test_the_schema_is_applied_after_the_accounts_it_points_at() -> None:
    """
    `app/owner.py` applies the schema files in the order of their names, and an
    event references the account that produced it. A name sorting before
    `identidade.sql` would fail on a database created from nothing — on the one
    machine nobody tests, and only on its first start.
    """
    from app import owner

    names = [schema.name for schema in owner.SCHEMAS]

    assert names.index("identidade.sql") < names.index("medicao.sql")


def test_nothing_billed_is_kept_in_the_schema_publishing_destroys() -> None:
    """
    Publishing runs `DROP SCHEMA core CASCADE`. A billing row kept there would
    be destroyed on every publication, and the month would be short by whatever
    was consumed before the last load.
    """
    assert "core." not in metering.INSERT_SQL
    assert "medicao.evento" in metering.INSERT_SQL

    schema = (SCHEMA_FILE).read_text(encoding="utf-8")

    assert "CREATE SCHEMA IF NOT EXISTS medicao" in schema
    assert "REFERENCES identidade.usuario" in schema
    assert "core." not in schema
