import type { LlmMessage } from "../provider.js";

export interface PromptTicket {
  subject: string;
  body: string;
}

export interface PromptKbSection {
  id: string;
  text: string;
}

export interface PromptTemplate {
  version: string;
  description: string;
  system: string;
  buildMessages(ticket: PromptTicket, sections: PromptKbSection[]): LlmMessage[];
}
