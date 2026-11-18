import { llmApiKeyStore } from '../../../configs/llmApiKeyStore'
import { LLMApiKeyModel } from '../../../models/LLMApiKeyModel'
import { LLMApiKeyService } from '../LLMApiKey.service'

jest.mock('../../../utilities/logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), info: jest.fn(), warn: jest.fn() }
}))
jest.mock('../../../configs/database', () => ({ sequelizeInit: {} }))
jest.mock('../../../utilities/secretCipher', () => ({
  encryptSecret: (value: string) => `enc(${value})`,
  decryptSecret: (value: string) => value.slice(4, -1)
}))
jest.mock('../../../models/LLMApiKeyModel', () => ({
  LLMApiKeyModel: { findAll: jest.fn(), upsert: jest.fn(), destroy: jest.fn() }
}))

const model = LLMApiKeyModel as jest.Mocked<typeof LLMApiKeyModel>

describe('LLMApiKeyService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    llmApiKeyStore.remove('openai')
    llmApiKeyStore.remove('anthropic')
    delete process.env.DEEPSEEK_API_KEY
  })

  it('saves an encrypted key and makes it available at runtime', async () => {
    await LLMApiKeyService.save('openai', 'sk-abcd1234')

    expect(model.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'openai',
        encryptedKey: 'enc(sk-abcd1234)',
        keyHint: '1234'
      })
    )
    expect(llmApiKeyStore.get('openai')).toBe('sk-abcd1234')
  })

  it('removes a key from storage and runtime', async () => {
    llmApiKeyStore.set('anthropic', 'sk-ant')
    await LLMApiKeyService.remove('anthropic')

    expect(model.destroy).toHaveBeenCalledWith({
      where: { provider: 'anthropic' },
      force: true
    })
    expect(llmApiKeyStore.get('anthropic')).toBeUndefined()
  })

  it('loads stored keys into the runtime store', async () => {
    model.findAll.mockResolvedValue([
      { provider: 'openai', encryptedKey: 'enc(sk-loaded)' }
    ] as never)
    await LLMApiKeyService.loadStoredKeys()

    expect(llmApiKeyStore.get('openai')).toBe('sk-loaded')
  })

  it('reports source per provider without exposing keys', async () => {
    process.env.DEEPSEEK_API_KEY = 'env-key'
    model.findAll.mockResolvedValue([{ provider: 'openai', keyHint: '1234' }] as never)

    expect(await LLMApiKeyService.findAll()).toEqual([
      { provider: 'openai', source: 'dashboard', keyHint: '1234' },
      { provider: 'anthropic', source: 'none', keyHint: null },
      { provider: 'deepseek', source: 'env', keyHint: null }
    ])
  })
})
