import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, testDb } from "./helpers.js";

const db = testDb();
const app = createTestApp({ db });

const validTicket = {
  subject: "Charged twice",
  body: "I was billed twice this month.",
  customerEmail: "sam@example.com",
};

beforeAll(async () => {
  await db.migrate.latest();
});

beforeEach(async () => {
  await db.raw("TRUNCATE tickets CASCADE");
});

afterAll(async () => {
  await db.destroy();
});

describe("GET /healthz", () => {
  it("reports ok when the database is reachable", async () => {
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("tickets CRUD", () => {
  it("creates, reads, updates, and deletes a ticket", async () => {
    const created = await request(app).post("/api/tickets").send(validTicket);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...validTicket, status: "open" });
    expect(created.headers.location).toBe(`/api/tickets/${created.body.id}`);

    const fetched = await request(app).get(`/api/tickets/${created.body.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body).toEqual(created.body);

    const updated = await request(app)
      .patch(`/api/tickets/${created.body.id}`)
      .send({ status: "closed" });
    expect(updated.status).toBe(200);
    expect(updated.body.status).toBe("closed");
    expect(updated.body.subject).toBe(validTicket.subject);
    expect(new Date(updated.body.updatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(created.body.updatedAt).getTime(),
    );

    const renamed = await request(app)
      .patch(`/api/tickets/${created.body.id}`)
      .send({ subject: "Charged twice in March" });
    expect(renamed.body).toMatchObject({ subject: "Charged twice in March", status: "closed" });

    const deleted = await request(app).delete(`/api/tickets/${created.body.id}`);
    expect(deleted.status).toBe(204);

    const gone = await request(app).get(`/api/tickets/${created.body.id}`);
    expect(gone.status).toBe(404);
  });

  it("lists newest first with status filter and pagination", async () => {
    for (const [i, status] of (["open", "closed", "open"] as const).entries()) {
      await request(app)
        .post("/api/tickets")
        .send({ ...validTicket, subject: `Ticket ${i}`, status });
    }

    const all = await request(app).get("/api/tickets");
    expect(all.body.total).toBe(3);
    expect(all.body.items.map((t: { subject: string }) => t.subject)).toEqual([
      "Ticket 2",
      "Ticket 1",
      "Ticket 0",
    ]);

    const open = await request(app).get("/api/tickets?status=open&limit=1");
    expect(open.body.total).toBe(2);
    expect(open.body.items).toHaveLength(1);
    expect(open.body.items[0].subject).toBe("Ticket 2");

    const page2 = await request(app).get("/api/tickets?status=open&limit=1&offset=1");
    expect(page2.body.items[0].subject).toBe("Ticket 0");
  });

  it("returns 400 with issues for invalid input", async () => {
    const res = await request(app)
      .post("/api/tickets")
      .send({ ...validTicket, customerEmail: "nope" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("validation_error");
    expect(res.body.issues[0].path).toEqual(["customerEmail"]);
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(app)
      .post("/api/tickets")
      .set("content-type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_json");
  });

  it("returns 404 for unknown and malformed ids", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect((await request(app).get(`/api/tickets/${unknown}`)).status).toBe(404);
    expect((await request(app).patch(`/api/tickets/${unknown}`).send({ status: "open" })).status).toBe(404);
    expect((await request(app).delete(`/api/tickets/${unknown}`)).status).toBe(404);
    expect((await request(app).get("/api/tickets/not-a-uuid")).status).toBe(404);
  });
});
