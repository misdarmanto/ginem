export const LLM_API_KEY_PROVIDERS = ['openai', 'anthropic', 'deepseek'] as const

export type LLMApiKeyProvider = (typeof LLM_API_KEY_PROVIDERS)[number]

const storedKeys = new Map<LLMApiKeyProvider, string>()

export const llmApiKeyStore = {
  get: (provider: LLMApiKeyProvider): string | undefined => storedKeys.get(provider),
  set: (provider: LLMApiKeyProvider, apiKey: string): void => {
    storedKeys.set(provider, apiKey)
  },
  remove: (provider: LLMApiKeyProvider): void => {
    storedKeys.delete(provider)
  }
}
