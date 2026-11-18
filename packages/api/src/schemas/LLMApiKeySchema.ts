import { z } from 'zod'
import { LLM_API_KEY_PROVIDERS } from '../configs/llmApiKeyStore'

export const llmApiKeyProviderParamSchema = z.object({
  provider: z.enum(LLM_API_KEY_PROVIDERS)
})

export const saveLLMApiKeyBodySchema = z.object({
  apiKey: z.string().trim().min(1).max(500)
})

export type ILLMApiKeyProviderParam = z.infer<typeof llmApiKeyProviderParamSchema>
export type ISaveLLMApiKey = z.infer<typeof saveLLMApiKeyBodySchema>
