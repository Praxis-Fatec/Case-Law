"""
Recording what the installation consumed, because the contract bills for it.

The firm pays for consumption rather than per seat: it holds one administrator
login and registers as many people as it wants. So what has to be counted is
work, not accounts, and three operations are the work worth counting —

- a **search**, the main cost, about 1.1 s of CPU each since the search by
  meaning landed: an embedding computed and 1.36M vectors scanned;
- a **scope export**, between 3 s and 120 s depending on the cut;
- a **thesis reading**, which is not machine time at all but money paid to
  Google per call, and is therefore passed through rather than estimated.

They cost different amounts, so each carries a weight from the settings and the
total is in weighted units. Everything else — signing in, paging, opening a
decision, reading an indicator — is free and is deliberately not recorded: a
row for it would cost more to store than the operation costs to serve, and
would bury what is actually invoiced.

Three rules hold this module together, and all three are about the request
being more important than the record.

**It never delays a request.** The row is written after the response has been
produced, as a background task on a connection of its own. A search already
takes about a second; metering adds nothing to it.

**It never bills a failure.** A request that raised never reaches the write at
all, because the error response is built elsewhere and carries none of this
request's background tasks. A route that answers its own refusal — the export
does, for a cut with nothing in it — says so with `discard`.

**It never breaks a request.** A write that raises is logged and dropped.
Losing a billing row costs a reconciliation; failing a paying customer's search
because the billing table was locked costs them their work.

Quotas, limits and blocking are not here, on purpose. They are a commercial
rule about what to do with these numbers, and this is only the measurement.
"""

import logging
from time import perf_counter
from typing import Annotated, Any, Literal

from fastapi import BackgroundTasks, Depends, Request
from psycopg.types.json import Jsonb

from app import sessions
from app.config import settings
from app.db import connection

logger = logging.getLogger(__name__)

Billable = Literal["busca", "exportacao", "tese"]

INSERT_SQL = """
INSERT INTO medicao.evento (usuario_id, tipo, unidades, duracao_ms, detalhe)
VALUES (%(person)s, %(kind)s, %(units)s, %(duration)s, %(detail)s)
"""


def units(kind: Billable) -> float:
    """
    What one operation of this kind costs, read when it is charged.

    Read from the settings per event rather than captured at import, so an
    environment that retunes a weight does not have to be restarted to charge
    the new one — and so a test can say what a weight is worth.
    """
    weights: dict[Billable, float] = {
        "busca": settings.usage_search_units,
        "exportacao": settings.usage_export_units,
        "tese": settings.usage_thesis_units,
    }
    return weights[kind]


class Measurement:
    """
    One billable request: measured while it runs, written once it has answered.

    A route gets one of these from `Metered` and ordinarily does nothing with
    it. It is worth holding on to for two reasons: to say the request produced
    nothing billable after all, with `discard`, and to record what the
    operation actually cost, with `describe` — the tokens of a model call, for
    instance, which are what Google bills and what a weight can be argued
    against later.
    """

    def __init__(self, kind: Billable, person: str | None, path: str) -> None:
        self.kind = kind
        self.person = person
        self.billable = True
        self.detail: dict[str, Any] = {"rota": path}
        self._started = perf_counter()

    def discard(self) -> None:
        """
        Do not bill this request: it produced nothing the customer asked for.

        For the routes that answer a refusal themselves instead of raising it.
        A raised refusal needs nothing — FastAPI builds that response without
        this request's background tasks, so the write never runs.
        """
        self.billable = False

    def describe(self, **detail: Any) -> None:
        """Record what this operation cost, for the invoice to be read behind."""
        self.detail.update(detail)

    @property
    def duration_ms(self) -> int:
        return max(0, round((perf_counter() - self._started) * 1000))

    def write(self) -> None:
        """
        Write the event, and swallow whatever stops it.

        Runs after the response. The breadth of the except is the point: behind
        this call sit a pool, a connection and a constraint, and not one of
        their failures is the reader's problem — the request has already been
        answered. The traceback goes to the log, where it is the operator's.
        """
        if not self.billable or self.person is None:
            return

        try:
            with connection() as conn:
                conn.execute(
                    INSERT_SQL,
                    {
                        "person": self.person,
                        "kind": self.kind,
                        "units": units(self.kind),
                        "duration": self.duration_ms,
                        "detail": Jsonb(self.detail),
                    },
                )
        except Exception:
            logger.exception(
                "the %s of %s could not be recorded for billing",
                self.kind,
                self.person,
            )


class Metered:
    """
    The dependency that bills a route, named on the route that is billed.

    Explicit per route rather than a middleware over all of them. A middleware
    would meter everything and then need a list of what to ignore, and the
    answer to "what does the customer pay for" would live in that list instead
    of in the code. Declared on the route, the billable surface is the three
    routes that say so, and a route added later is free until someone decides
    it is not.
    """

    def __init__(self, kind: Billable) -> None:
        self.kind = kind

    def __call__(self, request: Request, background: BackgroundTasks) -> Measurement:
        measurement = Measurement(
            self.kind, sessions.whoever_is_asking(request), request.url.path
        )
        background.add_task(measurement.write)
        return measurement


BilledSearch = Annotated[Measurement, Depends(Metered("busca"))]
BilledExport = Annotated[Measurement, Depends(Metered("exportacao"))]
BilledThesisReading = Annotated[Measurement, Depends(Metered("tese"))]
