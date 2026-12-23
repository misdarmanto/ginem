import { StatusCodes } from 'http-status-codes'
import { AppError } from '../../utilities/AppError'
import logger from '../../utilities/logger'
import { decryptSecret, encryptSecret } from '../../utilities/secretCipher'
import { LLMApiKeyModel } from '../../models/LLMApiKeyModel'
import {
  LLM_API_KEY_PROVIDERS,
  llmApiKeyStore,
  type LLMApiKeyProvider
} from '../../configs/llmApiKeyStore'

const KEY_HINT_LENGTH = 4

const ENV_KEY_NAMES: Record<LLMApiKeyProvider, string> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY'
}

export type LLMApiKeySource = 'dashboard' | 'env' | 'none'

export interface ILLMApiKeyStatus {
  provider: LLMApiKeyProvider
  source: LLMApiKeySource
  keyHint: string | null
}

export class LLMApiKeyService {
  static async loadStoredKeys(): Promise<void> {
    try {
      const rows = await LLMApiKeyModel.findAll({ where: { deleted: 0 } })
      rows.forEach((row) => {
        llmApiKeyStore.set(row.provider, decryptSecret(row.encryptedKey))
      })
    } catch (error) {
      logger.error(`[LLMApiKeyService] loadStoredKeys failed: ${String(error)}`)
    }
  }

  static async findAll(): Promise<ILLMApiKeyStatus[]> {
    try {
      const rows = await LLMApiKeyModel.findAll({ where: { deleted: 0 } })
      const hints = new Map(rows.map((row) => [row.provider, row.keyHint]))

      return LLM_API_KEY_PROVIDERS.map((provider) => {
        const hint = hints.get(provider)
        if (hint != null) return { provider, source: 'dashboard', keyHint: hint }
        const hasEnvKey = (process.env[ENV_KEY_NAMES[provider]] ?? '') !== ''
        return { provider, source: hasEnvKey ? 'env' : 'none', keyHint: null }
      })
    } catch (error) {
      logger.error(`[LLMApiKeyService] findAll failed: ${String(error)}`)
      throw new AppError(
        'Failed to fetch LLM API keys',
        StatusCodes.INTERNAL_SERVER_ERROR
      )
    }
  }

  static async save(provider: LLMApiKeyProvider, apiKey: string): Promise<void> {
    try {
      await LLMApiKeyModel.upsert({
        provider,
        encryptedKey: encryptSecret(apiKey),
        keyHint: apiKey.slice(-KEY_HINT_LENGTH),
        deleted: false
      })
      llmApiKeyStore.set(provider, apiKey)
    } catch (error) {
      if (error instanceof AppError) throw error
      logger.error(`[LLMApiKeyService] save failed: ${String(error)}`)
      throw new AppError('Failed to save LLM API key', StatusCodes.INTERNAL_SERVER_ERROR)
    }
  }

  static async remove(provider: LLMApiKeyProvider): Promise<void> {
    try {
      await LLMApiKeyModel.destroy({ where: { provider }, force: true })
      llmApiKeyStore.remove(provider)
    } catch (error) {
      logger.error(`[LLMApiKeyService] remove failed: ${String(error)}`)
      throw new AppError(
        'Failed to remove LLM API key',
        StatusCodes.INTERNAL_SERVER_ERROR
      )
    }
  }
}
