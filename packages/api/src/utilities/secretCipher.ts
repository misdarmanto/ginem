import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import { StatusCodes } from 'http-status-codes'
import { appConfigs } from '../configs/appConfig'
import { AppError } from './AppError'

const ALGORITHM = 'aes-256-gcm'
const IV_BYTES = 12
const SEPARATOR = ':'
const PAYLOAD_ENCODING = 'base64'

function deriveKey(): Buffer {
  const secret = appConfigs.secret.keyEncryption
  if (secret == null || secret === '') {
    throw new AppError(
      'SECRET_KEY_ENCRYPTION is not configured',
      StatusCodes.INTERNAL_SERVER_ERROR
    )
  }
  return createHash('sha256').update(secret).digest()
}

export function encryptSecret(plainText: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, deriveKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString(PAYLOAD_ENCODING))
    .join(SEPARATOR)
}

export function decryptSecret(payload: string): string {
  const [iv, authTag, encrypted] = payload
    .split(SEPARATOR)
    .map((part) => Buffer.from(part, PAYLOAD_ENCODING))
  const decipher = createDecipheriv(ALGORITHM, deriveKey(), iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}
