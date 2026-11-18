import { findAll, findDetail, selectModel, getSelectedModel } from './llmModel'
import { findAllApiKeys, saveApiKey, removeApiKey } from './llmApiKey'

export const SettingsController = {
  findAllLLMModel: findAll,
  findDetailLLMModel: findDetail,
  selectLLMModel: selectModel,
  getSelectedLLMModel: getSelectedModel,
  findAllLLMApiKeys: findAllApiKeys,
  saveLLMApiKey: saveApiKey,
  removeLLMApiKey: removeApiKey
}
