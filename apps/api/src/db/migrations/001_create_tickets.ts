import type { Knex } from "knex";

export async function up(db: Knex): Promise<void> {
  await db.schema.createTable("tickets", (t) => {
    t.uuid("id").primary().defaultTo(db.raw("gen_random_uuid()"));
    t.text("subject").notNullable();
    t.text("body").notNullable();
    t.text("customer_email").notNullable();
    t.text("status").notNullable().defaultTo("open");
    t.timestamp("created_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(db.fn.now());
    t.index(["status", "created_at"]);
  });
  await db.raw(
    "ALTER TABLE tickets ADD CONSTRAINT tickets_status_check CHECK (status IN ('open', 'pending', 'closed'))",
  );
}

export async function down(db: Knex): Promise<void> {
  await db.schema.dropTable("tickets");
}
