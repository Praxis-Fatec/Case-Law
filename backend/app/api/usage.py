"""
What the firm consumed in a month, for the invoice and for the argument about it.

One number would be enough to bill and useless to discuss. So the period comes
back three ways: the total, the total per billable operation, and the total per
account. A manager who is asked "why is this month larger" can answer it from
this response alone — which operation grew, and who ran it.

A manager's route, like `/reports` and `/users`. The breakdown names people and
says what each of them spent, and that is not something one analyst needs to
know about another.

Nothing here applies a quota, a limit or a block. That is a commercial rule
about these numbers and belongs to whoever writes the contract, not to the
measurement — and a measurement that refuses work is no longer a measurement.
"""

from datetime import datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from psycopg import Connection
from psycopg.rows import DictRow
from pydantic import BaseModel, Field

from app import sessions
from app.api.users import FORBIDDEN_RESPONSE
from app.db import get_connection
from app.errors import DATABASE_RESPONSES
from app.metering import Billable

router = APIRouter(tags=["usage"])

ZONE = ZoneInfo("America/Sao_Paulo")
"""
The firm's own clock, not UTC's.

A search at nine in the evening on the last day of the month belongs to the
month the person who ran it was in.
"""

PERIOD_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"

KINDS: tuple[Billable, ...] = ("busca", "exportacao", "tese")
"""
Every billable operation, listed so that each appears in a period's total even
when nobody used it. An invoice line that silently disappears at zero is a line
nobody can check against last month's.
"""

TOTALS_SQL = """
SELECT tipo, COUNT(*) AS operacoes, SUM(unidades) AS unidades
FROM medicao.evento
WHERE ocorrido_em >= %(from_instant)s AND ocorrido_em < %(to_instant)s
GROUP BY tipo
"""

PER_PERSON_SQL = """
-- An inner join loses nothing: an account is revoked, never deleted, so every
-- event still has the person who produced it.
SELECT u.id, u.nome, u.email, e.tipo,
       COUNT(*) AS operacoes, SUM(e.unidades) AS unidades
FROM medicao.evento AS e
JOIN identidade.usuario AS u ON u.id = e.usuario_id
WHERE e.ocorrido_em >= %(from_instant)s AND e.ocorrido_em < %(to_instant)s
GROUP BY u.id, u.nome, u.email, e.tipo
ORDER BY LOWER(u.nome), u.id, e.tipo
"""


class OperationTotal(BaseModel):
    operation: Billable = Field(
        description=(
            "`busca`, a search; `exportacao`, a scope export to PDF; `tese`, a "
            "thesis read by the model — the only one that is money paid out "
            "rather than machine time."
        ),
        examples=["busca"],
    )
    operations: int = Field(description="How many of them ran.", examples=[1420])
    units: float = Field(
        description=(
            "What they cost, in the weighted unit the contract is billed in. "
            "The weight in force when each one ran, never recomputed: an "
            "invoice already sent has to stay reproducible."
        ),
        examples=[1420.0],
    )


class PersonUsage(BaseModel):
    id: str
    name: str
    email: str
    operations: int
    units: float
    by_operation: list[OperationTotal] = Field(
        description="Only the operations this account actually ran."
    )


class Consumption(BaseModel):
    period: str = Field(
        description="The month this describes, as `YYYY-MM`.", examples=["2026-11"]
    )
    operations: int
    units: float = Field(description="What the firm owes for, in weighted units.")
    by_operation: list[OperationTotal] = Field(
        description="Every billable operation, including the ones nobody ran."
    )
    by_user: list[PersonUsage] = Field(
        description=(
            "Who produced it, by name. An account that ran nothing in the "
            "period is left out; the firm is billed for work, not for seats."
        )
    )


def _month(period: str) -> tuple[datetime, datetime]:
    """
    The half-open range of instants this month covers, in the firm's own zone.

    Half-open and computed from the calendar rather than from a count of days,
    so the hour a daylight change adds or removes is neither billed twice nor
    lost.
    """
    year, month = (int(part) for part in period.split("-"))
    start = datetime(year, month, 1, tzinfo=ZONE)
    following = (
        datetime(year + 1, 1, 1, tzinfo=ZONE)
        if month == 12
        else datetime(year, month + 1, 1, tzinfo=ZONE)
    )
    return start, following


def _totals(rows: list[DictRow]) -> list[OperationTotal]:
    counted = {str(row["tipo"]): row for row in rows}
    return [
        OperationTotal(
            operation=kind,
            operations=int(counted[kind]["operacoes"]) if kind in counted else 0,
            units=float(counted[kind]["unidades"]) if kind in counted else 0.0,
        )
        for kind in KINDS
    ]


def _people(rows: list[DictRow]) -> list[PersonUsage]:
    ordered: dict[str, list[DictRow]] = {}

    for row in rows:
        ordered.setdefault(str(row["id"]), []).append(row)

    people = []

    for identifier, theirs in ordered.items():
        by_operation = [
            OperationTotal(
                operation=row["tipo"],
                operations=int(row["operacoes"]),
                units=float(row["unidades"]),
            )
            for row in theirs
        ]
        people.append(
            PersonUsage(
                id=identifier,
                name=theirs[0]["nome"],
                email=theirs[0]["email"],
                operations=sum(each.operations for each in by_operation),
                units=sum(each.units for each in by_operation),
                by_operation=by_operation,
            )
        )

    return people


@router.get(
    "/usage",
    summary="What the firm consumed in a billing period",
    responses={**DATABASE_RESPONSES, **FORBIDDEN_RESPONSE},
)
def read_usage(
    _: Annotated[dict[str, Any], Depends(sessions.manager)],
    connection: Annotated[Connection[DictRow], Depends(get_connection)],
    period: Annotated[
        str,
        Query(
            pattern=PERIOD_PATTERN,
            description=(
                "The month to total, as `YYYY-MM`. Cut on São Paulo time, "
                "which is the month the people doing the work were in."
            ),
            examples=["2026-11"],
        ),
    ],
) -> Consumption:
    """
    Total a month of consumption: altogether, per operation and per account.

    A month with nothing in it answers zeros rather than an error — which is
    the correct answer for a period that has not started, and the only way to
    tell "nobody worked" apart from "the records are missing".
    """
    start, following = _month(period)
    window = {"from_instant": start, "to_instant": following}

    with connection.cursor() as cursor:
        cursor.execute(TOTALS_SQL, window)
        totals = _totals(cursor.fetchall())
        cursor.execute(PER_PERSON_SQL, window)
        people = _people(cursor.fetchall())

    return Consumption(
        period=period,
        operations=sum(total.operations for total in totals),
        units=sum(total.units for total in totals),
        by_operation=totals,
        by_user=people,
    )
