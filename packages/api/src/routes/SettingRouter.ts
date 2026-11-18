import { Router } from 'express'

import { SettingsController } from '../controllers/settings/index'
import { MiddleWares } from '../middlewares/index'
import {
  findAllLLMModelQuerySchema,
  llmModelIdParamSchema,
  selectLLMModelBodySchema
} from '../schemas/LLMModelSchema'

import {
  llmApiKeyProviderParamSchema,
  saveLLMApiKeyBodySchema
} from '../schemas/LLMApiKeySchema'

const SettingRoute = Router()

SettingRoute.use(MiddleWares.useAuthorization)

SettingRoute.get(
  '/',
  MiddleWares.validate({ query: findAllLLMModelQuerySchema }),
  SettingsController.findAllLLMModel
)

SettingRoute.get('/api-keys', SettingsController.findAllLLMApiKeys)

SettingRoute.post(
  '/api-keys/:provider',
  MiddleWares.allowAppRoles('admin', 'superAdmin'),
  MiddleWares.validate({
    params: llmApiKeyProviderParamSchema,
    body: saveLLMApiKeyBodySchema
  }),
  SettingsController.saveLLMApiKey
)

SettingRoute.delete(
  '/api-keys/:provider',
  MiddleWares.allowAppRoles('admin', 'superAdmin'),
  MiddleWares.validate({ params: llmApiKeyProviderParamSchema }),
  SettingsController.removeLLMApiKey
)

SettingRoute.get('/selected', SettingsController.getSelectedLLMModel)

SettingRoute.get(
  '/:id',
  MiddleWares.validate({ params: llmModelIdParamSchema }),
  SettingsController.findDetailLLMModel
)

SettingRoute.post(
  '/select',
  MiddleWares.validate({ body: selectLLMModelBodySchema }),
  SettingsController.selectLLMModel
)

export default SettingRoute
