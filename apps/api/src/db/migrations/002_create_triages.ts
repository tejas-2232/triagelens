import type { Knex } from "knex";

export async function up(db: Knex): Promise<void> {
  await db.schema.createTable("triages", (t) => {
    t.uuid("id").primary().defaultTo(db.raw("gen_random_uuid()"));
    t.uuid("ticket_id").notNullable().references("tickets.id").onDelete("CASCADE");
    t.text("status").notNullable();
    t.text("prompt_version").notNullable();
    t.text("provider").notNullable();
    t.text("model").notNullable();
    t.jsonb("output");
    t.text("error");
    t.jsonb("retrieved_sections").notNullable().defaultTo("[]");
    t.integer("input_tokens").notNullable();
    t.integer("output_tokens").notNullable();
    t.integer("latency_ms").notNullable();
    t.decimal("cost_usd", 12, 8).notNullable();
    t.timestamp("created_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.index(["ticket_id", "created_at"]);
  });
  await db.raw(
    "ALTER TABLE triages ADD CONSTRAINT triages_status_check CHECK (status IN ('succeeded', 'invalid_output', 'provider_error'))",
  );
}

export async function down(db: Knex): Promise<void> {
  await db.schema.dropTable("triages");
}
