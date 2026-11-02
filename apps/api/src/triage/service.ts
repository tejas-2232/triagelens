import type { Db } from "../db/client.js";
import type { PromptVersion } from "../llm/prompts/index.js";
import { logger } from "../telemetry/logger.js";
import { createTicketRepository } from "../tickets/repository.js";
import { createTriageRepository, type TriageRecord } from "./repository.js";
import { triageTicket, type TriageDeps } from "./triage.js";

export interface TriageServiceDeps extends TriageDeps {
  db: Db;
  defaultPromptVersion: PromptVersion;
}

export function createTriageService({ db, defaultPromptVersion, ...deps }: TriageServiceDeps) {
  const tickets = createTicketRepository(db);
  const triages = createTriageRepository(db);

  return {
    defaultPromptVersion,

    /** Returns undefined when the ticket doesn't exist. */
    async run(ticketId: string, promptVersion?: PromptVersion): Promise<TriageRecord | undefined> {
      const ticket = await tickets.get(ticketId);
      if (!ticket) return undefined;
      const outcome = await triageTicket(deps, ticket, promptVersion ?? defaultPromptVersion);
      const fields = {
        ticketId,
        status: outcome.status,
        promptVersion: outcome.promptVersion,
        latencyMs: outcome.latencyMs,
      };
      if (outcome.status === "succeeded") logger.info(fields, "triage succeeded");
      else logger.warn({ ...fields, error: outcome.error }, "triage failed");
      return triages.insert(ticketId, outcome);
    },

    listForTicket: (ticketId: string) => triages.listForTicket(ticketId),
  };
}

export type TriageService = ReturnType<typeof createTriageService>;
