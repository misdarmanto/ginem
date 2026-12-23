import { useCallback, useEffect, useRef, useState } from "react";
import { useToken } from "@/hooks/use-token";
import {
  buildChatSocketUrl,
  parseChatSocketPayload,
  parseChatSocketRequestId,
  parseChatSocketWarnings,
} from "@/services/chatSocket";
import { useAppContext } from "@/context/app.context.store";
import { agentService } from "@/services/agentService";

export type ChatSocketStatus = "idle" | "connecting" | "open" | "closed" | "error";

interface UseChatSocketOptions {
  /** Whether the socket should be connected. Defaults to true. */
  enabled?: boolean;
  onMessage: (text: string) => void;
}

export function useChatSocket({ enabled = true, onMessage }: UseChatSocketOptions) {
  const { getToken } = useToken();
  const { setAppAlert } = useAppContext();
  const setAppAlertRef = useRef(setAppAlert);
  setAppAlertRef.current = setAppAlert;
  const socketRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  // `getToken` is a new function identity on every render (useToken isn't
  // memoized). Reading it via a ref keeps it out of the effect's deps so the
  // socket doesn't get torn down and reopened on every re-render.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [status, setStatus] = useState<ChatSocketStatus>("idle");
  // requestId -> performance.now() when the command was sent
  const sentAtRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (!enabled) {
      setStatus("idle");
      return;
    }

    const token = getTokenRef.current() || "";
    const socket = new WebSocket(buildChatSocketUrl(token));
    socketRef.current = socket;
    setStatus("connecting");

    socket.onopen = () => setStatus("open");
    socket.onclose = () => setStatus("closed");
    socket.onerror = () => setStatus("error");
    socket.onmessage = (event) => {
      const requestId = parseChatSocketRequestId(event.data);
      const sentAt = requestId ? sentAtRef.current.get(requestId) : undefined;
      if (requestId && sentAt !== undefined) {
        sentAtRef.current.delete(requestId);
        void agentService.reportClientLatency(
          requestId,
          Math.round(performance.now() - sentAt),
        );
      }

      const warnings = parseChatSocketWarnings(event.data);
      if (warnings.length > 0) {
        setAppAlertRef.current({
          isDisplayAlert: true,
          message: warnings.join(" "),
          alertType: "warning",
        });
      }

      const text = parseChatSocketPayload(event.data);
      if (text) onMessageRef.current(text);
    };

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [enabled]);

  const sendMessage = useCallback((text: string): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    const requestId = crypto.randomUUID();
    sentAtRef.current.set(requestId, performance.now());
    socket.send(JSON.stringify({ message: text, requestId, channel: "chat" }));
    return true;
  }, []);

  return { status, sendMessage };
}
