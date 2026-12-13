# TriageLens: AI evals + observability workbench

A small full-stack app with one AI feature (support ticket triage) plus the
tooling a real team needs to trust it: traces for every model call, metrics,
and an eval harness that scores each prompt/model version against a golden
dataset and blocks regressions in CI.

Stack: Node + TypeScript, React, PostgreSQL, OpenTelemetry, Jaeger,
Prometheus, Grafana, Docker Compose, GitHub Actions. The model starts as a
deterministic mock behind a provider interface so a real provider can be
added later without touching callers.

## The AI feature

`POST /api/tickets/:id/triage` takes a ticket and returns:

```json
{
  "category": "billing | outage | account | bug | other",
  "priority": "p1 | p2 | p3",
  "summary": "one or two sentences",
  "suggestedReply": "draft reply",
  "citations": ["kb/refund-policy.md#section-2"]
}
```

Output is validated with a schema (zod). Invalid output is a recorded failure,
not a crash.

## Observability

- OpenTelemetry SDK in the API; one trace per request with child spans for
  retrieval, prompt build, model call, and output validation.
- Span attributes on the model call: `llm.provider`, `llm.model`,
  `llm.prompt_version`, `llm.tokens.input`, `llm.tokens.output`,
  `llm.latency_ms`, `llm.cost_usd`, `llm.output_valid`.
- Prompt and response bodies are stored in Postgres (`llm_calls` table) keyed
  by trace id, not in span attributes, with simple PII redaction before write.
- Prometheus metrics: request latency histogram, model latency histogram,
  token counters, invalid-output counter, eval score gauge per prompt version.
- Grafana dashboard provisioned from JSON in the repo.
- Structured JSON logs (pino) that include the trace id.

## Evals

- Golden dataset: ~50 fictional tickets in `evals/datasets/triage.jsonl`, each
  with expected category, priority, and required KB citation.
- Scorers (pure functions, unit tested):
  - `exactMatch` for category and priority
  - `schemaValid` for output shape
  - `citationPresent` checks the expected KB section is cited
  - `latencyBudget` fails calls above a threshold
  - `llmJudge` (optional, later) rates reply quality with a rubric
- Runner: `npm run eval -- --prompt v2` runs the dataset, writes an
  `eval_runs` row plus per-case `eval_results` rows, and prints a summary.
- Regression gate: CI runs evals with the mock provider and fails if any
  score drops below the baseline in `evals/baseline.json`.
- UI pages: eval runs list, run detail with failing cases, and side-by-side
  comparison of two prompt versions. Each case links to its Jaeger trace.

## Mock provider

`MockProvider` returns deterministic output from keyword rules, with
configurable latency and an error/invalid-output rate. That lets you show
evals catching a regression (e.g. prompt `v3` mislabels outages) and
dashboards showing latency spikes, with no API key.

## Repo structure

```
ai-app/
  apps/
    api/                    Express + TypeScript
      src/
        routes/             tickets, triage, evals
        llm/
          provider.ts       LlmProvider interface
          mockProvider.ts
          prompts/          v1.ts, v2.ts, v3.ts
        triage/             service, schema, retrieval over kb/
        telemetry/          otel setup, metrics, logger
        db/                 knex/drizzle client, migrations
      test/                 unit + integration (vitest, supertest)
    web/                    React + Vite
      src/pages/            Tickets, TicketDetail, EvalRuns, EvalRunDetail, Compare
  evals/
    datasets/triage.jsonl
    scorers/                one file per scorer + tests
    runner.ts
    baseline.json
  kb/                       fictional policy docs used for citations
  infra/
    docker-compose.yml      api, web, postgres, otel-collector, jaeger,
                            prometheus, grafana
    otel-collector.yaml
    prometheus.yml
    grafana/dashboards/triage.json
  .github/workflows/ci.yml  lint, test, eval gate, docker build
  package.json              npm workspaces
```

## Milestones

1. Monorepo, Express API, React shell, Postgres, tickets CRUD, Docker Compose.
2. Triage endpoint with mock provider, prompt versions, schema validation.
3. OpenTelemetry tracing to Jaeger, Prometheus metrics, Grafana dashboard.
4. Golden dataset, scorers, eval runner, results stored in Postgres.
5. Eval UI (runs, detail, compare) with links to traces.
6. CI regression gate and a seeded "bad prompt" demo.
7. Optional: real provider adapter and LLM-as-judge scorer.

## Local ports

| Service    | Host port | Notes                                     |
| ---------- | --------- | ----------------------------------------- |
| web        | 5173      | Vite dev server, or nginx in Compose      |
| api        | 3000      |                                           |
| postgres   | 5432      | `triagelens` and `triagelens_test` DBs    |
| grafana    | 3001      | Container listens on 3000; mapped to 3001 |
| jaeger     | 16686     | UI; receives traces from the collector    |
| prometheus | 9090      | Scrapes `api:3000/metrics`                |
| otel-collector | 4317, 4318 | OTLP gRPC/HTTP; forwards to Jaeger   |

Full stack: `npm run compose:up`. Local dev: `npm run compose:db`, then
`npm run db:seed` and `npm run dev` (API with tsx watch, web with Vite).

Create a repo-root `.env` from `.env.example` (both are gitignored) with
`POSTGRES_PASSWORD`, `DATABASE_URL`, and `TEST_DATABASE_URL`. For AWS infra,
copy `infra/terraform/terraform.tfvars.example` to `terraform.tfvars` locally
with your `my_ip_cidr` and `budget_email`.

## Demo script (for interviews)

1. Triage a ticket in the UI; open its trace in Jaeger.
2. Run evals for `v2` and `v3`; compare and show `v3` regressing on outages.
3. Open a PR that switches to `v3`; CI fails at the eval gate.
4. Show the Grafana panel for latency and invalid-output rate.
