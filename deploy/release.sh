#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ -f .env ] && ! grep -q "^FRONTEND_BIND=" .env; then
    printf 'FRONTEND_BIND=%s\n' "$(tailscale ip -4)" >> .env
fi

# Minted here and never anywhere else: a key that travels through the
# repository or the workflow is a key the sessions are no longer worth.
if [ -f .env ] && ! grep -q "^SESSION_SECRET=" .env; then
    printf 'SESSION_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
fi

if [ ! -f .env ]; then
    umask 077
    {
        printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        printf 'SESSION_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'BACKEND_BIND=%s\n' "$(tailscale ip -4)"
        printf 'FRONTEND_BIND=%s\n' "$(tailscale ip -4)"
    } > .env
fi

set -a
. ./.env
set +a

docker compose pull
docker compose up -d --remove-orphans

# The backend loads the embedding model before it answers, which takes about
# 90s on these machines. Sixty seconds of waiting failed a release on
# 2026-12-03 that was healthy ten seconds after the workflow gave up: the
# window has to be wider than the slowest honest start, not than the fastest.
HEALTH_DELAY=2
HEALTH_ATTEMPTS=90

for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
    if curl -fsS "http://${BACKEND_BIND}:8000/health" | grep -q '"status":"ok"' \
        && curl -fsS -o /dev/null "http://${FRONTEND_BIND}:8001/"; then
        echo "health ok"
        docker compose exec -T backend python -m app.owner migrar
        if [ "${PRUNE_IMAGES:-true}" = "true" ]; then
            docker image prune -f > /dev/null
        fi
        exit 0
    fi
    sleep "$HEALTH_DELAY"
done

echo "the api or the interface did not answer within $((HEALTH_ATTEMPTS * HEALTH_DELAY))s" >&2
docker compose ps --format '{{.Service}} {{.Status}}'
docker compose logs --tail=50 backend frontend
exit 1
