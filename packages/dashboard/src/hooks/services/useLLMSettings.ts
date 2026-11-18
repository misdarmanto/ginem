import { useApiGet } from "@/hooks/api/useApiGet";
import {
  useServiceDeleteMutation,
  useServicePostMutation,
} from "@/hooks/api/useApiMutations";
import { llmSettingsService, LLM_SETTINGS_API } from "@/services/llmSettingsService";
import type { LLMModel, LLMModelsResponse } from "@/types/LLMModel";
import type { LLMApiKeyProvider, LLMApiKeyStatus } from "@/types/LLMApiKey";

export function useLLMModelsQuery(search?: string) {
  return useApiGet<LLMModelsResponse>(
    `${LLM_SETTINGS_API.list}${search ? `?search=${encodeURIComponent(search)}` : ""}`,
  );
}

export function useSelectedLLMQuery() {
  // This endpoint might not be implemented in backend, so we retry less aggressively
  // and let the component handle the error gracefully
  return useApiGet<LLMModel>(LLM_SETTINGS_API.selected);
}

export function useSelectLLMMutation() {
  return useServicePostMutation<LLMModel, { modelId: string }>(
    (payload) => llmSettingsService.selectModel(payload.modelId),
    {
      invalidateGetPaths: [LLM_SETTINGS_API.selected],
    },
  );
}

export function useLLMApiKeysQuery() {
  return useApiGet<LLMApiKeyStatus[]>(LLM_SETTINGS_API.apiKeys);
}

export function useSaveLLMApiKeyMutation(successMessage: string) {
  return useServicePostMutation<
    unknown,
    { provider: LLMApiKeyProvider; apiKey: string }
  >((payload) => llmSettingsService.saveApiKey(payload.provider, payload.apiKey), {
    invalidateGetPaths: [LLM_SETTINGS_API.apiKeys],
    successMessage,
  });
}

export function useRemoveLLMApiKeyMutation(successMessage: string) {
  return useServiceDeleteMutation<unknown, LLMApiKeyProvider>(
    (provider) => llmSettingsService.removeApiKey(provider),
    { invalidateGetPaths: [LLM_SETTINGS_API.apiKeys], successMessage },
  );
}

export const useLLMSettingsService = () => llmSettingsService;
