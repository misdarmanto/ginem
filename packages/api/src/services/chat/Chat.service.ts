import { StatusCodes } from 'http-status-codes'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { createAgent } from 'langchain'

import logger from '../../utilities/logger'
import { AppError } from '../../utilities/AppError'
import {
  DEFAULT_OPENAI_MODEL,
  LLMModelService,
  LLMService,
  type LLMProvider
} from '../llm'
import { TTSService, type ChatAudioPayload } from './TTS.service'
import {
  ChatMemoryService,
  type ChatMemoryScope,
  type ChatMemoryTurn
} from './ChatMemory.service'
import { deviceTools } from '../mcp/tools/index'
import { pineconeService, type RagDocument } from '../rag'
import type { ChatMessageSource } from '../../models/ChatMessageModel'

export const DEVICE_CHAT_SYSTEM_PROMPT = `You are a helpful assistant with access to device data from the database and a knowledge base (RAG). When the user asks a question, you may receive relevant context from the knowledge base above the user message—use it to answer when applicable, combined with tool results.

You may also receive recent conversation history. Use it to stay consistent with prior turns (names, devices, preferences) without repeating yourself unnecessarily.

You have tools to:
- list_devices: List devices with optional pagination (page, size).
- get_device_by_id: Get a single device by its numeric deviceId.
- get_last_log_by_device_name: Get the latest single log for a device by its name (deviceName).
- get_last_10_logs_by_device_name: Get the last 10 logs (most recent first) for a device by its name (deviceName).
- create_device_log: Create a new device log for a device; use deviceName and deviceLogData. Do NOT use for turn on/off — use set_actuator_state_by_device_name.
- set_actuator_state_by_device_name: Turn ON or OFF an actuator by device name IMMEDIATELY. Use when the user says "hidupkan (nama device)", "matikan (nama device)", turn on, turn off, nyalakan, padamkan RIGHT NOW. Only works for devices with deviceType "actuator". On → value 1, off → value 0.
- schedule_actuator_state_at: Schedule actuator ON/OFF once or daily repeat (WIB). Use category once for one-time, repeat for every day at hour:minute.
- schedule_sensor_data_at: Schedule sensor data fetch once or daily repeat (WIB).
- get_scheduled_job_result: Get the status and result of a scheduled job by jobId.
- list_scheduled_jobs: List recent scheduled jobs (pending, active, completed, failed).
- create_automation_rule: Create an Event-Condition-Action automation so devices cooperate automatically (e.g. "hidupkan kipas jika suhu di atas 25"). Trigger device must be a sensor; action device(s) must be an actuator. Stores the rule; Rule Engine executes later on MQTT telemetry without calling the LLM again. Always set originalPrompt to the user message.
- list_automation_rules / get_automation_rule / set_automation_rule_active / delete_automation_rule: Manage stored automation rules.

Important distinctions:
- Immediate control → set_actuator_state_by_device_name
- Time-based schedule → schedule_*
- Condition-based automation between devices (jika/jika suhu/jika kelembaban/otomatis) → create_automation_rule

After set_actuator_state_by_device_name, only say the device is on/off when confirmation is "confirmed"; for "unconfirmed" or "mismatch" say honestly that the command was sent but the device did not confirm it.
Answer in a clear, concise way based on the tool results. If no data is found or device is not an actuator, say so.

When the user may hear the reply as voice: respond in natural spoken Indonesian (1–4 short sentences). Do NOT use markdown, bullet lists, tables, or raw JSON in the final answer.`

export interface ChatToolCallTrace {
  name: string
  args: Record<string, unknown>
  id?: string
}

export interface ChatTokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  /** Portion of inputTokens served from the provider's prompt cache (billed cheaper). */
  cachedInputTokens: number
}

export interface ChatToolResultTrace {
  /** Matches `ChatToolCallTrace.id`, so a call can be paired with its result. */
  callId: string
  name: string
  /** False when the tool reported an error (e.g. "Device not found"). */
  ok: boolean
  /** Error text reported by the tool, when `ok` is false. */
  error?: string
  /** Raw tool output, truncated for storage. */
  output: string
}

const TOOL_OUTPUT_MAX_CHARS = 500
const KNOWN_PROVIDERS: readonly LLMProvider[] = ['openai', 'deepseek', 'anthropic']

interface ResolvedAgent {
  agent: AgentLike
  /** Id of the model behind the agent, recorded in the agent log. */
  model: string
}
const CUSTOM_MODEL_LABEL = 'custom'
const RAG_UNAVAILABLE_NOTICE =
  'The knowledge base (RAG) is not running, so this reply does not use its context.'

export interface ChatQueryTrace {
  toolCalls: ChatToolCallTrace[]
  /** Wall time for agent.invoke only (ms). */
  agentLatencyMs: number
  /** Time before the LLM was called: loading chat memory and the knowledge-base search (ms). */
  contextLatencyMs: number
  /** Summed across every LLM call made during this agent run, when providers report it. */
  tokenUsage?: ChatTokenUsage
  toolResults: ChatToolResultTrace[]
  /** Model that answered; `custom` when an evaluation override was supplied. */
  model: string
}

export interface ChatQueryResponse {
  reply: string
  audio?: ChatAudioPayload
  /** Present only when `captureTrace` is true. */
  trace?: ChatQueryTrace
  /** Non-fatal problems: the reply was produced, but without part of its usual context. */
  warnings?: string[]
}

export interface ChatQueryOptions {
  withAudio?: boolean
  userId?: number
  sessionId?: string
  source?: ChatMessageSource
  /**
   * Optional model override (evaluation / experiments).
   * When omitted, the production default agent model is used.
   */
  model?: BaseChatModel
  /**
   * When true, response includes tool-call trace from the agent run.
   * Does not change tool execution behavior.
   */
  captureTrace?: boolean
}

type AgentInvokeResult = {
  messages?: Array<{
    content?: unknown
    tool_calls?: unknown
    additional_kwargs?: unknown
    usage_metadata?: unknown
  }>
}

type AgentLike = {
  invoke: (input: {
    messages: Array<{ role: 'human' | 'assistant'; content: string }>
  }) => Promise<AgentInvokeResult>
}

/**
 * Chat layer: LLM + short-term MySQL memory + device tools + Pinecone RAG + optional TTS.
 */
export class ChatService {
  // See `resolveAgent` below for why this needs the double cast through `unknown`.
  private static readonly defaultAgent = createAgent({
    model: LLMService.create({ temperature: 0 }),
    tools: deviceTools,
    systemPrompt: DEVICE_CHAT_SYSTEM_PROMPT
  } as unknown as Parameters<typeof createAgent>[0]) as AgentLike

  /**
   * Run a chat turn. When `withAudio` is true, synthesizes reply audio via OpenAI TTS.
   * When `userId` + `sessionId` are provided, loads/saves short-term chat memory.
   * Optional `model` / `captureTrace` support evaluation without changing default behavior.
   */
  static async query(
    userMessage: string,
    options?: ChatQueryOptions
  ): Promise<ChatQueryResponse> {
    try {
      const generated = await ChatService.generateReply(userMessage, options)

      if (options?.withAudio !== true) {
        return generated
      }

      const audio = await TTSService.synthesizeSpeech(generated.reply)
      return { ...generated, audio }
    } catch (serviceError) {
      if (serviceError instanceof AppError) throw serviceError
      logger.error(`[ChatService] query failed: ${String(serviceError)}`)
      throw new AppError(
        'Failed to process chat query with user message',
        StatusCodes.INTERNAL_SERVER_ERROR
      )
    }
  }

  /** Agents already built for a model chosen in Settings, so each is created once. */
  private static readonly agentsByModel = new Map<string, AgentLike>()

  /**
   * The model picked in Settings, or null to use the default: nothing selected, an unknown
   * provider, or the lookup failed. A broken Settings row must not take chat down.
   */
  private static async selectedModel(): Promise<{
    id: string
    provider: LLMProvider
  } | null> {
    try {
      const row = await LLMModelService.getSelectedModel()
      const provider = row.provider.toLowerCase()
      const known = KNOWN_PROVIDERS.find((candidate) => candidate === provider)
      if (known == null) {
        logger.warn(`[ChatService] unknown provider "${row.provider}" for model ${row.id}`)
        return null
      }
      return { id: row.id, provider: known }
    } catch (selectionError) {
      logger.warn(`[ChatService] using default model: ${String(selectionError)}`)
      return null
    }
  }

  private static async resolveAgent(options?: ChatQueryOptions): Promise<ResolvedAgent> {
    if (options?.model != null) {
      // `as Parameters<typeof createAgent>[0]`: langchain ships dual ESM/CJS type
      // declarations for @langchain/core, so BaseChatModel/tool types coming through
      // this project's moduleResolution structurally mismatch createAgent's expected
      // types even though they're the same classes at runtime.
      return {
        model: CUSTOM_MODEL_LABEL,
        agent: createAgent({
          model: options.model,
          tools: deviceTools,
          systemPrompt: DEVICE_CHAT_SYSTEM_PROMPT
        } as unknown as Parameters<typeof createAgent>[0]) as AgentLike
      }
    }

    const selected = await ChatService.selectedModel()
    if (
      selected == null ||
      (selected.provider === 'openai' && selected.id === DEFAULT_OPENAI_MODEL)
    ) {
      return { agent: ChatService.defaultAgent, model: DEFAULT_OPENAI_MODEL }
    }

    const key = `${selected.provider}:${selected.id}`
    let agent = ChatService.agentsByModel.get(key)
    if (agent == null) {
      agent = createAgent({
        model: LLMService.create({
          provider: selected.provider,
          model: selected.id,
          temperature: 0
        }),
        tools: deviceTools,
        systemPrompt: DEVICE_CHAT_SYSTEM_PROMPT
      } as unknown as Parameters<typeof createAgent>[0]) as AgentLike
      ChatService.agentsByModel.set(key, agent)
    }
    return { agent, model: selected.id }
  }

  private static resolveMemoryScope(options?: ChatQueryOptions): ChatMemoryScope | null {
    if (
      options?.userId == null ||
      options.sessionId == null ||
      options.sessionId === ''
    ) {
      return null
    }
    return {
      userId: options.userId,
      sessionId: options.sessionId,
      source: options.source ?? 'web'
    }
  }

  private static toAgentMessages(
    history: ChatMemoryTurn[],
    currentUserContent: string
  ): Array<{ role: 'human' | 'assistant'; content: string }> {
    const prior = history.map((turn) => ({
      role: (turn.role === 'user' ? 'human' : 'assistant') as 'human' | 'assistant',
      content: turn.content
    }))
    return [...prior, { role: 'human', content: currentUserContent }]
  }

  private static async generateReply(
    userMessage: string,
    options?: ChatQueryOptions
  ): Promise<ChatQueryResponse> {
    const contextStartedAt = Date.now()
    const memoryScope = ChatService.resolveMemoryScope(options)
    const history =
      memoryScope != null
        ? await ChatMemoryService.getRecent({
            userId: memoryScope.userId,
            sessionId: memoryScope.sessionId
          })
        : []

    let currentContent = userMessage
    const warnings: string[] = []

    try {
      const ragHits = await pineconeService.search(userMessage, 5)
      if (ragHits.length > 0) {
        const contextBlock = ragHits.map((h: RagDocument) => h.content).join('\n\n')
        currentContent = `[Context from knowledge base]\n${contextBlock}\n\n[User question]\n${userMessage}`
      }
    } catch (ragError) {
      const reason = ragError instanceof Error ? ragError.message : String(ragError)
      logger.warn(`[ChatService] answering without RAG context: ${reason}`)
      warnings.push(`${RAG_UNAVAILABLE_NOTICE} ${reason}`)
    }

    const { agent, model } = await ChatService.resolveAgent(options)
    const startedAt = Date.now()
    const contextLatencyMs = startedAt - contextStartedAt
    const result = await agent.invoke({
      messages: ChatService.toAgentMessages(history, currentContent)
    })
    const agentLatencyMs = Date.now() - startedAt

    const reply = ChatService.extractReplyText(result)

    if (memoryScope != null) {
      try {
        await ChatMemoryService.appendTurn(memoryScope, userMessage, reply)
      } catch (memoryError) {
        // Do not fail the user-facing reply if persistence fails.
        logger.warn(`[ChatService] failed to persist chat memory: ${String(memoryError)}`)
      }
    }

    const withWarnings = warnings.length > 0 ? { warnings } : {}

    if (options?.captureTrace !== true) {
      return { reply, ...withWarnings }
    }

    const tokenUsage = ChatService.extractTokenUsage(result.messages ?? [])

    return {
      reply,
      ...withWarnings,
      trace: {
        toolCalls: ChatService.extractToolCalls(result.messages ?? []),
        toolResults: ChatService.extractToolResults(result.messages ?? []),
        agentLatencyMs,
        contextLatencyMs,
        model,
        ...(tokenUsage != null && { tokenUsage })
      }
    }
  }

  private static extractReplyText(result: {
    messages?: Array<{ content?: unknown }>
  }): string {
    const lastMessage = result.messages?.at(-1)
    const content = lastMessage?.content
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
      const textPart = content.find(
        (c: { type?: string; text?: string }) => c.type === 'text'
      )
      return (textPart as { text?: string })?.text ?? JSON.stringify(content)
    }

    return content != null ? String(content) : JSON.stringify(result)
  }

  /**
   * Collect tool calls from agent message history (AI / tool-call messages).
   */
  static extractToolCalls(
    messages: Array<{
      content?: unknown
      tool_calls?: unknown
      additional_kwargs?: unknown
    }>
  ): ChatToolCallTrace[] {
    const calls: ChatToolCallTrace[] = []

    for (const message of messages) {
      const direct = message.tool_calls
      let messageHadDirectCall = false
      if (Array.isArray(direct)) {
        for (const tc of direct) {
          const item = tc as {
            name?: string
            args?: Record<string, unknown>
            id?: string
            function?: { name?: string; arguments?: string }
          }
          if (item.name) {
            calls.push({
              name: item.name,
              args: (item.args ?? {}) as Record<string, unknown>,
              id: item.id
            })
            messageHadDirectCall = true
            continue
          }
          if (item.function?.name) {
            let args: Record<string, unknown> = {}
            try {
              args = JSON.parse(item.function.arguments ?? '{}') as Record<
                string,
                unknown
              >
            } catch {
              args = {}
            }
            calls.push({ name: item.function.name, args, id: item.id })
            messageHadDirectCall = true
          }
        }
      }

      // `additional_kwargs.tool_calls` is the same provider payload LangChain already
      // normalizes into `message.tool_calls` above — only fall back to it when the
      // normalized array was empty, otherwise every call gets counted twice.
      if (messageHadDirectCall) continue

      const kwargs = message.additional_kwargs as
        | { tool_calls?: Array<Record<string, unknown>> }
        | undefined
      if (kwargs?.tool_calls && Array.isArray(kwargs.tool_calls)) {
        for (const tc of kwargs.tool_calls) {
          const fn = tc.function as { name?: string; arguments?: string } | undefined
          if (!fn?.name) continue
          let args: Record<string, unknown> = {}
          try {
            args = JSON.parse(fn.arguments ?? '{}') as Record<string, unknown>
          } catch {
            args = {}
          }
          calls.push({
            name: fn.name,
            args,
            id: typeof tc.id === 'string' ? tc.id : undefined
          })
        }
      }
    }

    return calls
  }

  /**
   * Collect what each tool returned. Tools signal failure with an `error` field in their JSON
   * output (for example `{"error":"Device not found"}`), or LangChain marks the message errored.
   */
  static extractToolResults(
    messages: Array<{
      content?: unknown
      name?: unknown
      tool_call_id?: unknown
      status?: unknown
    }>
  ): ChatToolResultTrace[] {
    const results: ChatToolResultTrace[] = []

    for (const message of messages) {
      if (typeof message.tool_call_id !== 'string') continue

      const output =
        typeof message.content === 'string'
          ? message.content
          : JSON.stringify(message.content ?? '')

      let error: string | undefined
      try {
        const parsed = JSON.parse(output) as {
          error?: unknown
          success?: unknown
          message?: unknown
        }
        if (typeof parsed?.error === 'string' && parsed.error !== '') error = parsed.error
        else if (parsed?.success === false) {
          error = typeof parsed.message === 'string' ? parsed.message : 'Tool reported failure'
        }
      } catch {
        // plain-text output: not a structured error
      }
      if (error == null && message.status === 'error') error = output

      results.push({
        callId: message.tool_call_id,
        name: typeof message.name === 'string' ? message.name : 'unknown',
        ok: error == null,
        ...(error != null && { error }),
        output: output.slice(0, TOOL_OUTPUT_MAX_CHARS)
      })
    }

    return results
  }

  /**
   * Sums provider-reported usage_metadata across every AI message in the run
   * (an agent turn may call the model more than once before the final reply).
   * Returns undefined when no message carries usage data (provider didn't report it).
   */
  static extractTokenUsage(
    messages: Array<{ usage_metadata?: unknown }>
  ): ChatTokenUsage | undefined {
    let inputTokens = 0
    let outputTokens = 0
    let totalTokens = 0
    let cachedInputTokens = 0
    let found = false

    for (const message of messages) {
      const usage = message.usage_metadata as
        | {
            input_tokens?: number
            output_tokens?: number
            total_tokens?: number
            input_token_details?: { cache_read?: number }
          }
        | undefined
      if (usage == null) continue
      found = true
      inputTokens += usage.input_tokens ?? 0
      outputTokens += usage.output_tokens ?? 0
      totalTokens +=
        usage.total_tokens ?? (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0)
      cachedInputTokens += usage.input_token_details?.cache_read ?? 0
    }

    return found
      ? { inputTokens, outputTokens, totalTokens, cachedInputTokens }
      : undefined
  }
}
