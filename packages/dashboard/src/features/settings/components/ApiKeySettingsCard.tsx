import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  useLLMApiKeysQuery,
  useRemoveLLMApiKeyMutation,
  useSaveLLMApiKeyMutation,
} from "@/hooks/services";
import type { LLMApiKeyProvider, LLMApiKeyStatus } from "@/types/LLMApiKey";

const PROVIDER_LABELS: Record<LLMApiKeyProvider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
};

const SOURCE_LABEL_KEYS = {
  dashboard: "settings.apiKeys.sourceDashboard",
  env: "settings.apiKeys.sourceEnv",
  none: "settings.apiKeys.sourceNone",
} as const;

const SOURCE_CHIP_COLORS = {
  dashboard: "success",
  env: "info",
  none: "default",
} as const;

function ApiKeyRow({ status }: { status: LLMApiKeyStatus }) {
  const { t } = useTranslation();
  const [apiKey, setApiKey] = useState("");
  const save = useSaveLLMApiKeyMutation(t("settings.apiKeys.savedSuccess"));
  const remove = useRemoveLLMApiKeyMutation(t("settings.apiKeys.removedSuccess"));
  const busy = save.isPending || remove.isPending;

  const handleSave = () =>
    save.mutate(
      { provider: status.provider, apiKey: apiKey.trim() },
      { onSuccess: () => setApiKey("") },
    );

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" mb={1}>
        <Typography fontWeight={600}>{PROVIDER_LABELS[status.provider]}</Typography>
        <Chip
          size="small"
          color={SOURCE_CHIP_COLORS[status.source]}
          label={`${t(SOURCE_LABEL_KEYS[status.source])}${
            status.keyHint ? ` (••••${status.keyHint})` : ""
          }`}
        />
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <TextField
          fullWidth
          size="small"
          type="password"
          autoComplete="off"
          label={t("settings.apiKeys.apiKeyLabel")}
          value={apiKey}
          disabled={busy}
          onChange={(event) => setApiKey(event.target.value)}
        />
        <Button
          variant="contained"
          disabled={busy || apiKey.trim() === ""}
          onClick={handleSave}
        >
          {t("settings.apiKeys.save")}
        </Button>
        <Button
          variant="outlined"
          color="error"
          disabled={busy || status.source !== "dashboard"}
          onClick={() => remove.mutate(status.provider)}
        >
          {t("settings.apiKeys.remove")}
        </Button>
      </Stack>
    </Box>
  );
}

export default function ApiKeySettingsCard() {
  const { t } = useTranslation();
  const { data, isLoading } = useLLMApiKeysQuery();

  return (
    <Card sx={{ borderRadius: 2 }}>
      <CardContent sx={{ p: 4 }}>
        <Typography variant="h6" fontWeight={600} mb={1}>
          {t("settings.apiKeys.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" mb={3}>
          {t("settings.apiKeys.subtitle")}
        </Typography>
        {isLoading ? (
          <CircularProgress size={20} />
        ) : (
          <Stack spacing={3}>
            {data?.map((status) => (
              <ApiKeyRow key={status.provider} status={status} />
            ))}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
