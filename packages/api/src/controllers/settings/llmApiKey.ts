import { type Response } from 'express'
import { StatusCodes } from 'http-status-codes'

import { type IAuthenticatedRequest } from '../../interfaces/shared/request.interface'
import { LLMApiKeyService } from '../../services/llm'
import { handleError } from '../../utilities/requestHandler'
import { ResponseData } from '../../utilities/response'
import {
  type ILLMApiKeyProviderParam,
  type ISaveLLMApiKey
} from '../../schemas/LLMApiKeySchema'

export const findAllApiKeys = async (
  req: IAuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const result = await LLMApiKeyService.findAll()
    return res.status(StatusCodes.OK).json(ResponseData.success({ data: result }))
  } catch (serverError) {
    return handleError(res, serverError)
  }
}

export const saveApiKey = async (
  req: IAuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { provider } = req.params as unknown as ILLMApiKeyProviderParam
    const { apiKey } = req.body as ISaveLLMApiKey
    await LLMApiKeyService.save(provider, apiKey)
    return res
      .status(StatusCodes.OK)
      .json(ResponseData.success({ message: 'API key saved successfully' }))
  } catch (serverError) {
    return handleError(res, serverError)
  }
}

export const removeApiKey = async (
  req: IAuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { provider } = req.params as unknown as ILLMApiKeyProviderParam
    await LLMApiKeyService.remove(provider)
    return res
      .status(StatusCodes.OK)
      .json(ResponseData.success({ message: 'API key removed successfully' }))
  } catch (serverError) {
    return handleError(res, serverError)
  }
}
