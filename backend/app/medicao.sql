-- What the installation consumed, one row per billable operation.
--
-- Deliberately outside `core`, for the reason `identidade` and `qualidade` are:
-- publishing the treated data runs `DROP SCHEMA core CASCADE` and renames the
-- staging schema over it. A billing record kept there would be destroyed on
-- every publication, without a word, and the month's invoice would be short by
-- however much was consumed before the last load.
--
-- Applied after `identidade.sql`, which the glob in `app/owner.py` gives for
-- free: it applies the schema files in the order of their names, and `medicao`
-- sorts after `identidade`. An event belongs to the account that produced it,
-- so that order is not a detail.
--
-- One firm uses this system. Consumption therefore rolls up to the
-- installation, and the account is recorded for the breakdown rather than to
-- separate one tenant's usage from another's.

CREATE SCHEMA IF NOT EXISTS medicao;

CREATE TABLE IF NOT EXISTS medicao.evento (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- The instant the operation was recorded, not the start of its
    -- transaction: two operations in the same second still come back in the
    -- order they happened, and the billing period is cut on this column.
    ocorrido_em TIMESTAMPTZ NOT NULL DEFAULT CLOCK_TIMESTAMP(),

    usuario_id  UUID        NOT NULL REFERENCES identidade.usuario (id),

    -- Which billable operation. Three, and the check is what keeps a fourth
    -- from being invented in a route and invoiced as something nobody priced.
    tipo        TEXT        NOT NULL,

    -- What it costs, in the weighted unit the contract is billed in. A search
    -- and an export are not the same amount of machine, and a model call is
    -- not machine at all, so the count is in units rather than in requests.
    -- The weights live in the application settings, tunable per environment;
    -- what was charged is frozen here, because a weight that changes must not
    -- rewrite an invoice that was already sent.
    unidades    NUMERIC(12, 4) NOT NULL,

    -- How long the operation took. Kept beside the units so a weight can be
    -- argued against measurements instead of against memory.
    duracao_ms  INTEGER     NOT NULL,

    -- What the operation was, in whatever shape the operation has. The model
    -- call records the tokens Google counted, which is the cost it is billed
    -- by; a search and an export record the route. JSONB rather than columns
    -- because the three have nothing in common worth a shared column.
    detalhe     JSONB       NOT NULL DEFAULT '{}'::JSONB,

    CONSTRAINT tipo_cobrado CHECK (tipo IN ('busca', 'exportacao', 'tese')),
    CONSTRAINT unidades_nao_negativas CHECK (unidades >= 0),
    CONSTRAINT duracao_nao_negativa CHECK (duracao_ms >= 0),
    CONSTRAINT detalhe_e_objeto CHECK (JSONB_TYPEOF(detalhe) = 'object')
);

-- The period total reads a month of rows and nothing else.
CREATE INDEX IF NOT EXISTS evento_recentes
    ON medicao.evento (ocorrido_em DESC);

-- The per-account breakdown within that period.
CREATE INDEX IF NOT EXISTS evento_do_usuario
    ON medicao.evento (usuario_id, ocorrido_em DESC);

-- Append-only, and enforced rather than agreed. A billing record is evidence
-- of what was consumed: correcting one is deciding, after the fact, what a
-- customer used. A correction is a commercial conversation, not an UPDATE, and
-- an invoice nobody can reproduce from these rows is worth nothing.
CREATE OR REPLACE FUNCTION medicao.somente_insercao() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'medicao.evento is append-only: % is refused', TG_OP
        USING HINT = 'A consumption record is never corrected in place.';
END;
$$;

DROP TRIGGER IF EXISTS evento_somente_insercao ON medicao.evento;

CREATE TRIGGER evento_somente_insercao
    BEFORE UPDATE OR DELETE OR TRUNCATE ON medicao.evento
    FOR EACH STATEMENT EXECUTE FUNCTION medicao.somente_insercao();
