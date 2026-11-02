import { describe, expect, it } from "vitest";
import {
  createTicketSchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../src/tickets/schema.js";

describe("createTicketSchema", () => {
  it("defaults status to open and trims text", () => {
    const parsed = createTicketSchema.parse({
      subject: "  Refund  ",
      body: "Please refund me",
      customerEmail: "a@example.com",
    });
    expect(parsed).toEqual({
      subject: "Refund",
      body: "Please refund me",
      customerEmail: "a@example.com",
      status: "open",
    });
  });

  it("rejects bad email, blank subject, and unknown status", () => {
    const result = createTicketSchema.safeParse({
      subject: "   ",
      body: "x",
      customerEmail: "not-an-email",
      status: "escalated",
    });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["subject", "customerEmail", "status"]));
  });
});

describe("updateTicketSchema", () => {
  it("accepts a partial update", () => {
    expect(updateTicketSchema.parse({ status: "closed" })).toEqual({ status: "closed" });
  });

  it("rejects an empty update", () => {
    expect(updateTicketSchema.safeParse({}).success).toBe(false);
  });
});

describe("listTicketsQuerySchema", () => {
  it("coerces query strings and applies defaults", () => {
    expect(listTicketsQuerySchema.parse({ limit: "10" })).toEqual({ limit: 10, offset: 0 });
  });

  it("caps limit at 100", () => {
    expect(listTicketsQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
  });
});
