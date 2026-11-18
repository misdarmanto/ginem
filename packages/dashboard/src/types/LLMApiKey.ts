export type LLMApiKeyProvider = "openai" | "anthropic" | "deepseek";

export type LLMApiKeySource = "dashboard" | "env" | "none";

export interface LLMApiKeyStatus {
  provider: LLMApiKeyProvider;
  source: LLMApiKeySource;
  keyHint: string | null;
}
