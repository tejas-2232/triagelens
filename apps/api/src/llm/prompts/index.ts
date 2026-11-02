import type { PromptTemplate } from "./types.js";
import { v1 } from "./v1.js";
import { v2 } from "./v2.js";
import { v3 } from "./v3.js";

export const promptVersions = ["v1", "v2", "v3"] as const;
export type PromptVersion = (typeof promptVersions)[number];

const prompts: Record<PromptVersion, PromptTemplate> = { v1, v2, v3 };

export function getPrompt(version: PromptVersion): PromptTemplate {
  return prompts[version];
}

export function listPrompts(): PromptTemplate[] {
  return promptVersions.map((v) => prompts[v]);
}

export type { PromptTemplate } from "./types.js";
