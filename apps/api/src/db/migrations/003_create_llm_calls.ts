import type { Knex } from "knex";

export async function up(db: Knex): Promise<void> {
  await db.schema.alterTable("triages", (t) => {
    t.text("trace_id");
    t.index(["trace_id"]);
  });

  await db.schema.createTable("llm_calls", (t) => {
    t.uuid("id").primary().defaultTo(db.raw("gen_random_uuid()"));
    t.text("trace_id");
    t.text("span_id");
    t.uuid("triage_id").references("triages.id").onDelete("CASCADE");
    t.text("provider").notNullable();
    t.text("model").notNullable();
    t.text("prompt_version").notNullable();
    t.text("status").notNullable();
    // Redacted before insert.
    t.jsonb("request_messages").notNullable();
    t.text("response_text");
    t.text("error");
    t.integer("input_tokens").notNullable();
    t.integer("output_tokens").notNullable();
    t.integer("latency_ms").notNullable();
    t.decimal("cost_usd", 12, 8).notNullable();
    t.timestamp("created_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.index(["trace_id"]);
    t.index(["triage_id"]);
  });
}

export async function down(db: Knex): Promise<void> {
  await db.schema.dropTable("llm_calls");
  await db.schema.alterTable("triages", (t) => {
    t.dropColumn("trace_id");
  });
}
