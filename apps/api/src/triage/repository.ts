import type { Db } from "../db/client.js";
import type { PromptVersion } from "../llm/prompts/index.js";
import { redactPii } from "../llm/redact.js";
import type { TriageOutput } from "./schema.js";
import type { TriageOutcome, TriageStatus } from "./triage.js";

interface TriageRow {
  id: string;
  ticket_id: string;
  status: TriageStatus;
  prompt_version: PromptVersion;
  provider: string;
  model: string;
  output: TriageOutput | null;
  error: string | null;
  retrieved_sections: string[];
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  cost_usd: string;
  trace_id: string | null;
  created_at: Date;
}

export interface TriageRecord {
  id: string;
  ticketId: string;
  status: TriageStatus;
  promptVersion: PromptVersion;
  provider: string;
  model: string;
  result: TriageOutput | null;
  error: string | null;
  retrievedSections: string[];
  usage: { inputTokens: number; outputTokens: number };
  latencyMs: number;
  costUsd: number;
  traceId: string | null;
  createdAt: Date;
}

function toRecord(row: TriageRow): TriageRecord {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    status: row.status,
    promptVersion: row.prompt_version,
    provider: row.provider,
    model: row.model,
    result: row.output,
    error: row.error,
    retrievedSections: row.retrieved_sections,
    usage: { inputTokens: row.input_tokens, outputTokens: row.output_tokens },
    latencyMs: row.latency_ms,
    costUsd: Number(row.cost_usd),
    traceId: row.trace_id,
    createdAt: row.created_at,
  };
}

export function createTriageRepository(db: Db) {
  return {
    /** Stores the triage and its redacted model call in one transaction. */
    async insert(ticketId: string, outcome: TriageOutcome): Promise<TriageRecord> {
      return db.transaction(async (trx) => {
        const usage = {
          input_tokens: outcome.usage.inputTokens,
          output_tokens: outcome.usage.outputTokens,
          latency_ms: outcome.latencyMs,
          cost_usd: outcome.costUsd,
        };
        const [row] = await trx("triages")
          .insert({
            ticket_id: ticketId,
            status: outcome.status,
            prompt_version: outcome.promptVersion,
            provider: outcome.provider,
            model: outcome.model,
            // pg would serialize JS arrays as Postgres arrays, not JSON.
            output: outcome.output && JSON.stringify(outcome.output),
            error: outcome.error,
            retrieved_sections: JSON.stringify(outcome.retrievedSections),
            trace_id: outcome.traceId,
            ...usage,
          })
          .returning("*");
        const triage = row as TriageRow;

        await trx("llm_calls").insert({
          trace_id: outcome.traceId,
          span_id: outcome.llmSpanId,
          triage_id: triage.id,
          provider: outcome.provider,
          model: outcome.model,
          prompt_version: outcome.promptVersion,
          status: outcome.status,
          request_messages: JSON.stringify(
            outcome.messages.map((m) => ({ ...m, content: redactPii(m.content) })),
          ),
          response_text: outcome.responseText && redactPii(outcome.responseText),
          error: outcome.error,
          ...usage,
        });

        return toRecord(triage);
      });
    },

    async listForTicket(ticketId: string, limit = 20): Promise<TriageRecord[]> {
      const rows = await db<TriageRow>("triages")
        .where({ ticket_id: ticketId })
        .orderBy([
          { column: "created_at", order: "desc" },
          { column: "id", order: "desc" },
        ])
        .limit(limit);
      return rows.map(toRecord);
    },
  };
}

export type TriageRepository = ReturnType<typeof createTriageRepository>;
