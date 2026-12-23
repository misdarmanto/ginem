import { CONFIGS } from "@/config/env";

export const CHAT_WS_PATH = "/chat/ws";

export interface ChatSocketPayload {
  type?: string;
  requestId?: string;
  reply?: string;
  message?: string;
  content?: string;
  data?: {
    reply?: string;
    message?: string;
    content?: string;
    warnings?: string[];
  };
}

/** Builds the chat WebSocket URL from the REST base URL, e.g. http://host/api/v1 -> ws://host/api/v1/chat/ws?token=... */
export function buildChatSocketUrl(token: string): string {
  const httpBase = CONFIGS.baseUrl || "";
  const wsBase = httpBase.replace(/^http/i, "ws").replace(/\/+$/, "");
  return `${wsBase}${CHAT_WS_PATH}?token=${encodeURIComponent(token)}`;
}

/**
 * Extracts a chat reply from an incoming socket frame. The backend sends
 * `{ type: "chat.reply", data: { reply } }`, but a flat `{ reply }` (or
 * `message`/`content`) shape is also accepted. Returns null for frames that
 * aren't a chat reply (e.g. connection/ack/system events), so callers don't
 * render those as fake bot messages.
 */
export function parseChatSocketPayload(raw: string): string | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as ChatSocketPayload;
    const reply =
      parsed?.data?.reply ??
      parsed?.data?.message ??
      parsed?.data?.content ??
      parsed?.reply ??
      parsed?.message ??
      parsed?.content;
    return reply ? String(reply) : null;
  } catch {
    return raw;
  }
}

/**
 * Non-fatal problems the backend reports alongside a reply, e.g. the knowledge base (RAG)
 * being down so the answer was produced without its context. Empty when there are none.
 */
export function parseChatSocketWarnings(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as ChatSocketPayload;
    const warnings = parsed?.data?.warnings;
    return Array.isArray(warnings) ? warnings.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Request id echoed by the backend on `chat.reply` / `chat.error` frames, so the browser can
 * match a reply to the command it sent. Null for frames without one (e.g. the connection ack).
 */
export function parseChatSocketRequestId(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as ChatSocketPayload;
    return typeof parsed?.requestId === "string" && parsed.requestId
      ? parsed.requestId
      : null;
  } catch {
    return null;
  }
}
