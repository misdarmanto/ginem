import { DataTypes, type Model } from 'sequelize'
import { sequelizeInit } from '../configs/database'
import { BaseModelFields, type IBaseModelFields } from '../interfaces/baseModelFields'
import { type LLMApiKeyProvider } from '../configs/llmApiKeyStore'

export interface ILLMApiKeyAttributes extends IBaseModelFields {
  provider: LLMApiKeyProvider
  encryptedKey: string
  keyHint: string
}

export type ILLMApiKeyCreationAttributes = Omit<
  ILLMApiKeyAttributes,
  'createdAt' | 'updatedAt' | 'deletedAt'
>

export interface LLMApiKeyInstance
  extends Model<ILLMApiKeyAttributes, ILLMApiKeyCreationAttributes>,
    ILLMApiKeyAttributes {}

export const LLMApiKeyModel = sequelizeInit.define<LLMApiKeyInstance>(
  'LLMApiKeys',
  {
    ...BaseModelFields,
    provider: {
      type: DataTypes.STRING(50),
      primaryKey: true,
      allowNull: false
    },
    encryptedKey: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    keyHint: {
      type: DataTypes.STRING(8),
      allowNull: false
    }
  },
  {
    tableName: 'llm_api_keys',
    timestamps: true,
    paranoid: true,
    underscored: true
  }
)
