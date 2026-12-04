import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import embeddings, errors
from app.api import (
    courts,
    decisions,
    divergence,
    doctrine,
    exports,
    filters,
    health,
    indicators,
    legislation,
    opposing,
    related,
    reports,
    saved_decisions,
    searches,
    session,
    thesis,
    usage,
    users,
)
from app.config import settings
from app.db import pool
from app.sessions import gate

TAGS = [
    {
        "name": "saved searches",
        "description": "Named search expressions and filters, private to their authenticated owner.",
    },
    {
        "name": "search",
        "description": "Finding decisions across the collected courts.",
    },
    {
        "name": "indicators",
        "description": "What the collection is: how recent, and how distributed.",
    },
    {
        "name": "doctrine",
        "description": (
            "Legal scholarship that treats what a decision settled. "
            "Enrichment: a decision opens whether this answers or not."
        ),
    },
    {
        "name": "legislation",
        "description": (
            "The laws and articles a decision applied, parsed from the fixed "
            "format the court publishes them in."
        ),
    },
    {
        "name": "quality",
        "description": (
            "Readers reporting a classification they believe is wrong. A "
            "report is recorded for review and never changes what is published."
        ),
    },
    {
        "name": "accounts",
        "description": (
            "Signing in, and a manager running their company's access. "
            "Everything else on this API requires an account."
        ),
    },
    {
        "name": "usage",
        "description": (
            "What the firm consumed, for a contract billed by consumption. "
            "Searches, exports and thesis readings, weighted and totalled by "
            "period. A manager's view."
        ),
    },
    {
        "name": "infrastructure",
        "description": "Operational endpoints. Not part of the product surface.",
    },
]


@asynccontextmanager
async def lifespan(_: FastAPI):
    """
    O modelo sobe junto com o servidor, não na primeira busca.

    Carregá-lo custa 2,9 s. Pago aqui, ninguém espera; pago no primeiro
    pedido, um leitor espera — e era esse leitor que estourava o teto de 2 s
    da US A sozinho, com a busca inteira levando 38 ms depois disso.

    Sem `EMBEDDING_MODEL_PATH` não há o que carregar e a chamada não faz nada.
    """
    pool.open()
    await asyncio.to_thread(embeddings.warm)
    yield
    pool.close()


app = FastAPI(
    title="Case Law API",
    summary="Consolidation and analysis of judicial precedents.",
    description=(
        "Search decisions across Brazilian courts, inspect the reasoning and "
        "measure how a subject is being judged.\n\n"
        "Every result links back to the document on the court's official site: "
        "the source always prevails over any summary this API produces."
    ),
    version="0.1.0",
    openapi_tags=TAGS,
    lifespan=lifespan,
    # Closed by default, on the application rather than on each router: adding
    # a router is not a chance to forget. What may be reached without an
    # account is named in `sessions.PUBLIC_PATHS`, in one readable place.
    dependencies=[Depends(gate)],
    root_path=settings.root_path,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

errors.register(app)

app.include_router(health.router)
app.include_router(saved_decisions.router)
app.include_router(decisions.router)
app.include_router(divergence.router)
app.include_router(courts.router)
app.include_router(filters.router)
app.include_router(indicators.router)
app.include_router(exports.router)
app.include_router(doctrine.router)
app.include_router(legislation.router)
app.include_router(reports.router)
app.include_router(searches.router)
app.include_router(session.router)
app.include_router(users.router)
app.include_router(usage.router)
app.include_router(thesis.router)
app.include_router(related.router)
app.include_router(opposing.router)
