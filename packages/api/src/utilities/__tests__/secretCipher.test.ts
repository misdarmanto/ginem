import { decryptSecret, encryptSecret } from '../secretCipher'

jest.mock('../../configs/appConfig', () => ({
  appConfigs: { secret: { keyEncryption: 'test-encryption-secret' } }
}))

describe('secretCipher', () => {
  it('round-trips a secret', () => {
    expect(decryptSecret(encryptSecret('sk-test-1234'))).toBe('sk-test-1234')
  })

  it('does not expose the plain text and varies per call', () => {
    const first = encryptSecret('sk-test-1234')
    expect(first).not.toContain('sk-test-1234')
    expect(encryptSecret('sk-test-1234')).not.toBe(first)
  })

  it('rejects a tampered payload', () => {
    const [iv, tag] = encryptSecret('sk-test-1234').split(':')
    const tampered = [iv, tag, Buffer.from('tampered').toString('base64')].join(':')
    expect(() => decryptSecret(tampered)).toThrow()
  })
})
