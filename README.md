# TriageLens

A full-stack support **ticket triage** workbench: one AI feature (classify, prioritize, draft a reply with KB citations) plus the observability pieces you need to debug and trust it—traces, metrics, dashboards, and structured logs. The LLM is a **deterministic mock** behind a provider interface so you can demo the flow without API keys.

For the full product vision (eval harness, CI gate, eval UI), see [PLAN.md](./PLAN.md).

## Implemented today

### Backend (`apps/api`)

- **Express 5** API (TypeScript, ESM) with npm workspace `@triagelens/api`.
- **Tickets CRUD** — `GET/POST /api/tickets`, `GET/PATCH/DELETE /api/tickets/:id` with Zod validation.
- **Triage** — `POST /api/tickets/:id/triage` (optional `promptVersion`: `v1` | `v2` | `v3`), `GET /api/tickets/:id/triages` for history.
- **Prompt catalog** — `GET /api/prompts` lists versions and the configured default.
- **Triage output schema** — category, priority, summary, suggested reply, KB citations; invalid JSON or schema violations are recorded as failures, not process crashes.
- **KB retrieval** — loads fictional docs from `kb/`, scores sections for the ticket text, injects context into prompts.
- **`MockProvider`** — keyword-based deterministic responses with configurable latency, error rate, and invalid-output rate (`LLM_PROVIDER=mock` only for now).
- **Postgres (Knex)** — migrations for `tickets`, `triages`, and `llm_calls` (prompt/response bodies keyed by trace id, with PII redaction before persist).
- **OpenTelemetry** — trace per triage with spans for retrieval, prompt build, model call, and validation; OTLP export to the collector in Compose.
- **Prometheus** — `/metrics` (HTTP latency, LLM latency, tokens, invalid output, etc.).
- **Logging** — Pino JSON logs via `pino-http`, trace-aware.
- **Health** — `GET /healthz` (includes DB check).
- **Tests** — Vitest + Supertest (tickets, triage routes, schema, retrieval, mock provider, redaction, tracing).

### Frontend (`apps/web`)

- **React + Vite** SPA with React Router.
- **Tickets list** — create tickets, open detail.
- **Ticket detail** — view, edit, delete; **Triage** panel to pick a prompt version, run triage, view history, usage/cost, and link to **Jaeger** for the trace.
- **Evals** (`/evals`) — runs list filtered by dataset and prompt; run detail with per-scorer scores, per-category pass counts, and failing cases (expected vs actual, failed checks, Jaeger trace); side-by-side compare of two runs showing regressed / fixed cases and score deltas.

### Evals (`evals/`)

- **Datasets** — golden `evals/datasets/triage.jsonl` (51 cases) and held-out `holdout.jsonl` (30 cases), mostly relabelled Polaris Support Tickets (CC BY-SA 4.0); see `evals/datasets/README.md`.
- **Scorers** — schema validity, category match, priority match, citation present, latency budget.
- **Runner** — `npm run eval -- --prompt v2` (golden) or `npm run eval:holdout -- --prompt v2`; results land in `eval_runs` / `eval_results`, each case is traced (`triagelens-evals` service in Jaeger when `OTEL_EXPORTER_OTLP_ENDPOINT` is set), and the latest scores are exported as the `eval_score` Prometheus metric shown in Grafana.
- **API** — `GET /api/evals/runs`, `GET /api/evals/runs/:id`, `GET /api/evals/compare?base=&head=`.

### Knowledge base

- Markdown articles under `kb/` (refunds, billing, outages, account access, bugs) used for retrieval and citations.

### Infrastructure

- **Docker Compose** (`infra/docker-compose.yml`) — Postgres, API, web (nginx), OpenTelemetry collector, Jaeger, Prometheus, Grafana with provisioned datasources and the triage dashboard JSON.
- **Dockerfiles** for API and web (multi-stage build from repo root).
- **Optional AWS Terraform** (`infra/terraform/`) — Ubuntu EC2 in the default VPC, SSH restricted by `my_ip_cidr`, monthly cost budget alerts. Local secrets live in gitignored `terraform.tfvars` (see `terraform.tfvars.example` on disk).

### Repo tooling

- npm **workspaces** at the root; Node **≥ 26**.
- Root scripts: `dev`, `build`, `test`, `db:migrate`, `db:seed`, `compose:up` / `compose:down` / `compose:db`.

## Not implemented yet

Planned in [PLAN.md](./PLAN.md) but not in the tree yet:

- Baseline regression gate and GitHub Actions CI
- Real LLM provider adapter and optional LLM-as-judge scorer

## Getting started

### Prerequisites

- Node.js ≥ 26
- Docker (for full stack or Postgres-only)
- Copy env templates locally (both are **gitignored**):

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, DATABASE_URL, TEST_DATABASE_URL (and related vars)
```

For Terraform, copy `infra/terraform/terraform.tfvars.example` → `infra/terraform/terraform.tfvars` and set your real `my_ip_cidr` and `budget_email`.

### Database and dev servers

```bash
npm install
npm run compose:db          # Postgres on localhost:5432
npm run db:migrate
npm run db:seed
npm run dev                 # API :3000, web Vite :5173 (see app package scripts)
```

### Full stack in Docker

Ensure repo-root `.env` defines `POSTGRES_PASSWORD`. The `compose:*` scripts pass `--env-file .env`; when calling `docker compose` directly, add `--env-file .env` too. In Compose the API connects to the `postgres` service, built from the `POSTGRES_*` values.

```bash
npm run compose:up
```

| Service        | Host port | URL / notes                          |
| -------------- | --------- | ------------------------------------ |
| Web            | 5173      | http://localhost:5173                |
| API            | 3000      | http://localhost:3000                |
| Grafana        | 3001      | http://localhost:3001 (default admin password via env) |
| Jaeger UI      | 16686     | http://localhost:16686               |
| Prometheus     | 9090      | http://localhost:9090                |
| OTLP (HTTP)    | 4318      | For local API `OTEL_EXPORTER_OTLP_ENDPOINT` |

### Tests

Integration tests need Postgres and `TEST_DATABASE_URL` in `.env`:

```bash
npm test
```

## API quick reference

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/healthz` | Liveness + DB |
| GET | `/metrics` | Prometheus text |
| GET/POST | `/api/tickets` | List / create |
| GET/PATCH/DELETE | `/api/tickets/:id` | Read / update / delete |
| POST | `/api/tickets/:id/triage` | Run triage (`{ "promptVersion": "v2" }` optional) |
| GET | `/api/tickets/:id/triages` | Triage history for ticket |
| GET | `/api/prompts` | Available prompt versions |

Example triage response shape (when successful):

```json
{
  "category": "billing",
  "priority": "p2",
  "summary": "...",
  "suggestedReply": "...",
  "citations": ["kb/refund-policy.md#section-2"]
}
```

## Project layout

```
apps/
  api/          Express API, LLM mock, triage pipeline, telemetry, migrations, tests
  web/          React UI
kb/             Fictional support KB markdown
infra/
  docker-compose.yml
  prometheus.yml, otel-collector.yaml
  grafana/      Dashboards + provisioning
  terraform/    Optional AWS host (secrets gitignored)
PLAN.md         Roadmap and interview demo script
```

## License

Private project unless otherwise noted in the remote repository settings.
