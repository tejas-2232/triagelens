export interface LlmMessage {
  role: "system" | "user";
  content: string;
}

export interface LlmRequest {
  messages: LlmMessage[];
  model?: string;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  text: string;
  provider: string;
  model: string;
  usage: LlmUsage;
  costUsd: number;
}

export interface LlmProvider {
  readonly name: string;
  readonly defaultModel: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

export class LlmProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "LlmProviderError";
  }
}
