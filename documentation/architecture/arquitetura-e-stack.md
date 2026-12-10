# Arquitetura e stack

Este documento é para quem acabou de chegar e precisa saber do que o sistema é
feito, onde fica cada coisa no repositório e como as peças estão organizadas no
servidor.

O processo de trabalho em volta disso — branch, PR, merge, deploy — está em
[Processo do time](../processo-do-time.md).

---

## 1. As partes do sistema

```mermaid
flowchart LR
    U["Navegador"] --> N["nginx<br/>na VPS"]
    N --> F["Frontend<br/>React, build estático"]
    N --> B["Backend<br/>FastAPI"]
    F --> B
    B --> P[("PostgreSQL 17<br/>+ pgvector")]
    L["Pipeline<br/>dlt + SQLMesh"] --> P
```

São três artefatos de código e um banco:

- **Frontend** — a interface. Compilada para arquivos estáticos e servida por um
  nginx dentro do próprio container.
- **Backend** — a API. É a única parte que fala com o banco em tempo de uso.
- **Pipeline** — a carga do acervo. Roda em lote, fora do servidor, e escreve no
  banco. Não faz parte do que está no ar.
- **PostgreSQL** — com a extensão `pgvector`, porque a busca por significado
  compara vetores dentro do próprio banco.

---

## 2. A stack

| Parte | Linguagem | O que usa | Qualidade | Testes |
|---|---|---|---|---|
| Backend | Python 3.12 | FastAPI, uvicorn, psycopg 3 com pool | ruff, mypy | pytest |
| Frontend | TypeScript 5 | React 18, Vite, React Router, Recharts, Phosphor Icons | eslint, prettier, `tsc` | vitest, Testing Library |
| Pipeline | Python 3.12 | dlt (extração), SQLMesh (transformação) | — | pytest |
| Banco | — | PostgreSQL 17 com pgvector | — | — |
| Entrega | — | Docker, Docker Compose, GitHub Actions, registro `ghcr.io` | — | — |
| Rede | — | Tailscale, nginx e certbot na VPS | — | — |

Dependências que valem conhecer antes de esbarrar nelas:

| O quê | Para quê |
|---|---|
| `argon2-cffi` | Hash das senhas |
| `pyjwt` | Sessão do usuário |
| `playwright` | Renderiza o PDF da exportação — por isso o CI instala um Chromium |
| `sentence-transformers` e `torch` | Geram os vetores. Ficam num grupo opcional (`embeddings`): quem não mexe em busca semântica não instala |
| `google-adk` | O agente |

O gerenciador de pacotes do Python é o **uv** (`uv sync --locked`, `uv run`), e o
do frontend é o **npm** (`npm ci`).

---

## 3. Onde fica cada coisa

```
backend/
  app/          a aplicação
    api/        uma rota por arquivo: decisions, searches, indicators, exports…
    *.sql       o schema: identidade, leitura, qualidade, pesquisa
    main.py     onde as rotas são montadas
  tests/
  Dockerfile

frontend/
  src/
    api/        as chamadas ao backend
    pages/      uma página por rota da interface
    components/ o que é reaproveitado entre páginas
    search/     a busca e seus filtros
    session/    login e sessão
    tests/
  Dockerfile    build com Vite, servido por nginx

pipeline/
  sources/            extração de cada tribunal, com dlt
  transformations/
    models/           os modelos SQLMesh: raw → treated → core
    audits/           as verificações que barram dado inconsistente
    seeds/
  tests/

deploy/        docker-compose.dev.yml, docker-compose.prod.yml, release.sh
infra/         nginx (o que fica na frente) e postgres/init.sql (as extensões)
documentation/
.github/workflows/   ci.yml, deploy-dev.yml, deploy-producao.yml, guard-protected-branches.yml
```

---

## 4. Como está organizado na VPS

```
                internet
                   │ 443
                   ▼
   ┌───────────────────────────────┐
   │  nginx  (na VPS, fora do      │
   │          Docker)              │
   └───┬───────────────────────┬───┘
       │                       │
       │ jurisfonte…           │ dev.jurisfonte…  (senha)
       ▼                       ▼
   produção, na mesma      desenvolvimento, na Raspberry Pi,
   máquina                 alcançada pelo Tailscale
```

Em cada ambiente roda um projeto Compose com **três containers**:

| Container | Imagem | Porta publicada | O que é |
|---|---|---|---|
| `postgres` | `pgvector/pgvector:pg17` | nenhuma | O banco. Volume `pgdata`, e os scripts SQL de criação montados em `docker-entrypoint-initdb.d` |
| `backend` | `ghcr.io/praxis-fatec/case-law-backend` | `8000` | uvicorn. O modelo de embedding entra por um volume somente-leitura |
| `frontend` | `ghcr.io/praxis-fatec/case-law-frontend` | `8001` → `80` | O build estático servido por um nginx interno |

Seis coisas que explicam o resto:

**As portas são publicadas no IP do Tailscale, não em `0.0.0.0`.** `BACKEND_BIND`
e `FRONTEND_BIND` recebem o endereço do tailnet. Nenhum container fica alcançável
pela internet; só o nginx da VPS, que é quem tem endereço público.

**A Raspberry não abre porta nenhuma para fora.** O nginx da VPS chega nela por
dentro do tailnet.

**O banco sobrevive ao deploy.** O volume `pgdata` não é recriado — subir uma
versão nova troca os containers de aplicação, não os dados. Os scripts SQL em
`docker-entrypoint-initdb.d` só rodam quando o volume é criado pela primeira vez.

**O backend só sobe depois que o banco passa no healthcheck.** É o
`depends_on: condition: service_healthy` do Compose.

**Os segredos nascem na máquina.** No primeiro deploy, o `release.sh` sorteia a
senha do Postgres e o `SESSION_SECRET` e escreve o `.env` ali mesmo. Eles não
passam pelo repositório nem pelo workflow.

**Tudo tem `restart: unless-stopped`.** Reiniciar a máquina sobe a pilha inteira
de novo, sem ninguém.

---

## 5. O que muda entre os dois ambientes

| | Desenvolvimento | Produção |
|---|---|---|
| Máquina | Raspberry Pi | VPS |
| Projeto Compose | `case-law-dev` | `case-law-prod` |
| Arquivo | `deploy/docker-compose.dev.yml` | `deploy/docker-compose.prod.yml` |
| Imagem | tag `:dev` | a tag do commit publicado |
| `ENVIRONMENT` | `development` | `production` |
| Endereço | `dev.jurisfonte.pedrohenribeiro.com`, atrás de senha | `jurisfonte.pedrohenribeiro.com` |
| Imagens antigas | apagadas depois do deploy | mantidas, para voltar atrás |

Fora isso os dois arquivos são iguais — de propósito: o ambiente de
desenvolvimento serve para encontrar em casa o que apareceria em produção.

A API fica sob `/api` no mesmo endereço da interface. O navegador enxerga uma
origem só, e CORS nunca entra na conversa; a aplicação sabe do prefixo pela
variável `ROOT_PATH`, que é o que faz o Swagger gerar as URLs certas.

---

## 6. Onde você mexe

| Se a tarefa é… | O arquivo está em |
|---|---|
| Rota nova ou regra de negócio da API | `backend/app/api/` e `backend/app/` |
| Tela, gráfico, filtro | `frontend/src/pages/`, `components/`, `search/` |
| Fonte nova de tribunal | `pipeline/sources/` |
| Coluna ou tabela nova no acervo | `pipeline/transformations/models/`, com a auditoria correspondente |
| O que sobe no servidor | `deploy/` |
| nginx, certificado, extensões do banco | `infra/` |
| CI ou deploy | `.github/workflows/` |

---

## 7. O modelo de dados

O acervo é construído em camadas: **raw** recebe o que veio do tribunal sem
alteração, **treated** limpa e normaliza, e **core** é o que a API lê.

O desenho das tabelas de `core` — a tabela fato, suas dimensões e as chaves entre
elas — está em [`case_law.dbml`](../features/case_law.dbml), que abre no
`dbdiagram.io`.
