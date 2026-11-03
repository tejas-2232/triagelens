import type { Knex } from "knex";

export async function up(db: Knex): Promise<void> {
  await db.schema.createTable("eval_runs", (t) => {
    t.uuid("id").primary().defaultTo(db.raw("gen_random_uuid()"));
    t.text("status").notNullable().defaultTo("running");
    t.text("prompt_version").notNullable();
    t.text("provider").notNullable();
    t.text("model").notNullable();
    t.text("dataset").notNullable();
    t.text("dataset_sha256").notNullable();
    t.integer("case_count").notNullable();
    t.integer("latency_budget_ms").notNullable();
    t.text("git_sha");
    // Pass rate per scorer plus "overall", e.g. {"category_match": 0.94}.
    t.jsonb("scores").notNullable().defaultTo("{}");
    t.integer("passed_cases").notNullable().defaultTo(0);
    t.integer("input_tokens").notNullable().defaultTo(0);
    t.integer("output_tokens").notNullable().defaultTo(0);
    t.decimal("cost_usd", 12, 8).notNullable().defaultTo(0);
    t.integer("latency_p50_ms");
    t.integer("latency_p95_ms");
    t.text("error");
    t.timestamp("started_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.timestamp("finished_at", { useTz: true });
    t.index(["prompt_version", "finished_at"]);
  });
  await db.raw(
    "ALTER TABLE eval_runs ADD CONSTRAINT eval_runs_status_check CHECK (status IN ('running', 'completed', 'failed'))",
  );

  await db.schema.createTable("eval_results", (t) => {
    t.uuid("id").primary().defaultTo(db.raw("gen_random_uuid()"));
    t.uuid("run_id").notNullable().references("eval_runs.id").onDelete("CASCADE");
    t.text("case_id").notNullable();
    t.jsonb("tags").notNullable();
    t.text("subject").notNullable();
    t.text("body").notNullable();
    t.jsonb("expected").notNullable();
    t.text("status").notNullable();
    t.jsonb("output");
    t.text("error");
    // Redacted before insert.
    t.text("response_text");
    t.jsonb("scores").notNullable();
    t.boolean("passed").notNullable();
    t.integer("latency_ms").notNullable();
    t.integer("input_tokens").notNullable();
    t.integer("output_tokens").notNullable();
    t.decimal("cost_usd", 12, 8).notNullable();
    t.text("trace_id");
    t.timestamp("created_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.unique(["run_id", "case_id"]);
  });
}

export async function down(db: Knex): Promise<void> {
  await db.schema.dropTable("eval_results");
  await db.schema.dropTable("eval_runs");
}
