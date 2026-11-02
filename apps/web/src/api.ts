export const ticketStatuses = ["open", "pending", "closed"] as const;
export type TicketStatus = (typeof ticketStatuses)[number];

export interface Ticket {
  id: string;
  subject: string;
  body: string;
  customerEmail: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TicketInput {
  subject: string;
  body: string;
  customerEmail: string;
  status: TicketStatus;
}

export interface TicketList {
  items: Ticket[];
  total: number;
}

export type TriageCategory = "billing" | "outage" | "account" | "bug" | "other";
export type TriagePriority = "p1" | "p2" | "p3";
export type TriageStatus = "succeeded" | "invalid_output" | "provider_error";

export interface TriageResult {
  category: TriageCategory;
  priority: TriagePriority;
  summary: string;
  suggestedReply: string;
  citations: string[];
}

export interface Triage {
  id: string;
  ticketId: string;
  status: TriageStatus;
  promptVersion: string;
  provider: string;
  model: string;
  result: TriageResult | null;
  error: string | null;
  retrievedSections: string[];
  usage: { inputTokens: number; outputTokens: number };
  latencyMs: number;
  costUsd: number;
  traceId: string | null;
  createdAt: string;
}

const jaegerUrl: string = import.meta.env.VITE_JAEGER_URL ?? "http://localhost:16686";

export function traceUrl(traceId: string): string {
  return `${jaegerUrl}/trace/${traceId}`;
}

export interface PromptInfo {
  version: string;
  description: string;
}

interface ValidationIssue {
  path: (string | number)[];
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: ValidationIssue[] = [],
    readonly triage?: Triage,
  ) {
    super(message);
  }

  fieldErrors(): Record<string, string> {
    return Object.fromEntries(this.issues.map((i) => [String(i.path[0]), i.message]));
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const triage = res.status === 502 && data.status ? (data as Triage) : undefined;
    const message = data.message ?? data.error ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, message, data.issues, triage);
  }
  return data as T;
}

export const api = {
  listTickets(params: { status?: TicketStatus; limit?: number; offset?: number } = {}) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) query.set(key, String(value));
    }
    return request<TicketList>(`/api/tickets?${query}`);
  },
  getTicket: (id: string) => request<Ticket>(`/api/tickets/${id}`),
  createTicket: (input: TicketInput) =>
    request<Ticket>("/api/tickets", { method: "POST", body: JSON.stringify(input) }),
  updateTicket: (id: string, input: Partial<TicketInput>) =>
    request<Ticket>(`/api/tickets/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteTicket: (id: string) => request<void>(`/api/tickets/${id}`, { method: "DELETE" }),
  listPrompts: () => request<{ defaultVersion: string; items: PromptInfo[] }>("/api/prompts"),
  listTriages: (ticketId: string) =>
    request<{ items: Triage[] }>(`/api/tickets/${ticketId}/triages`),
  async runTriage(ticketId: string, promptVersion: string): Promise<Triage> {
    try {
      return await request<Triage>(`/api/tickets/${ticketId}/triage`, {
        method: "POST",
        body: JSON.stringify({ promptVersion }),
      });
    } catch (err) {
      // A 502 still carries the recorded (failed) triage.
      if (err instanceof ApiError && err.triage) return err.triage;
      throw err;
    }
  },
};
