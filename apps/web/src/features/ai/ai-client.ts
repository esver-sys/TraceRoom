import type { TraceRoomEngine } from '@traceroom/core'
import { i18n } from '../../i18n/index.js'
import { type AiDraft, startAiDraft } from './ai-draft.js'
import { TOOL_DECLARATIONS, executeLocalTool } from './ai-tools.js'

const EDIT_TARGETS = new Map([
  ['modify_item', 'itemId'],
  ['modify_wall', 'wallId'],
  ['modify_opening', 'openingId'],
  ['update_room_style', 'roomId'],
])

// Match individual properties, including dimension and swing fields. A successful change to
// wall height cannot resolve a failed move on that wall. New placements have no stable ID.
function editKeys(tool: string, args: Record<string, unknown>): string[] {
  const idKey = EDIT_TARGETS.get(tool)
  if (!idKey || typeof args[idKey] !== 'string') return []
  return Object.entries(args).flatMap(([field, value]) => {
    if (field === idKey) return []
    const key = [tool, args[idKey], field]
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.keys(value).map((part) => JSON.stringify([...key, part]))
    }
    return [JSON.stringify(key)]
  })
}

export interface AiApiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface AiToolExecutionLog {
  tool: string
  args: Record<string, unknown>
  result: string
  isError?: boolean
}

export interface AiTurnResult {
  reply: string
  logs: AiToolExecutionLog[]
  draft: AiDraft | null
}

/**
 * Runs an OpenAI-compatible multi-step semantic tool-calling session against TraceRoomEngine.
 * Only a completed turn can produce a draft for explicit approval.
 */
export async function runBuiltInAiPrompt(
  engine: TraceRoomEngine,
  config: AiApiConfig,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<AiTurnResult> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const logs: AiToolExecutionLog[] = []
  const messages: Array<Record<string, unknown>> = [
    {
      role: 'system',
      content: i18n.t('aiClient.system'),
    },
    { role: 'user', content: userPrompt },
  ]

  const { draftEngine, finish } = startAiDraft(engine, `AI：${userPrompt.slice(0, 18)}`)
  const failures = new Map<string, { step: number; message: string }>()

  for (let step = 0; step < 6; step++) {
    const resp = await fetch(endpoint, {
      method: 'POST',
      ...(signal && { signal }),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        tools: TOOL_DECLARATIONS,
        tool_choice: 'auto',
        temperature: 0.3,
      }),
    })

    if (!resp.ok) {
      const text = await resp.text()
      throw new Error(
        i18n.t('aiClient.apiError', { status: resp.status, value: text.slice(0, 200) }),
      )
    }

    const data = (await resp.json()) as {
      choices?: Array<{
        finish_reason?: string | null
        message?: {
          content?: string | null
          tool_calls?: Array<{
            id: string
            function: { name: string; arguments: string }
          }>
        }
      }>
    }
    const choice = data.choices?.[0]
    const msg = choice?.message
    if (!msg) throw new Error(i18n.t('aiClient.empty'))
    signal?.throwIfAborted()
    const toolCalls = msg.tool_calls ?? []
    if (!Array.isArray(toolCalls)) throw new Error(i18n.t('aiClient.invalid'))
    const reason = choice?.finish_reason
    if (reason && reason !== 'stop' && !(reason === 'tool_calls' && toolCalls.length > 0)) {
      throw new Error(i18n.t('aiClient.unfinished', { reason }))
    }
    if (toolCalls.length === 0) {
      if (failures.size) {
        const errors = new Set([...failures.values()].map((failure) => failure.message))
        throw new Error(i18n.t('aiClient.toolFailure', { value: [...errors].join('；') }))
      }
      if (typeof msg.content !== 'string' || !msg.content.trim())
        throw new Error(i18n.t('aiClient.noResult'))
      return { reply: msg.content, logs, draft: finish() }
    }

    messages.push(msg as Record<string, unknown>)
    for (const tc of toolCalls) {
      if (
        !tc?.function ||
        typeof tc.id !== 'string' ||
        typeof tc.function.name !== 'string' ||
        typeof tc.function.arguments !== 'string'
      )
        throw new Error(i18n.t('aiClient.invalid'))
      const parsedArgs: Record<string, unknown> = JSON.parse(tc.function.arguments)
      if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) {
        throw new Error(i18n.t('aiClient.arguments'))
      }
      const exec = executeLocalTool(draftEngine, tc.function.name, parsedArgs)
      const keys = editKeys(tc.function.name, parsedArgs)
      if (!keys.length && exec.isError) keys.push(String(logs.length))
      for (const key of keys) {
        // Calls issued together cannot be replies to one another's errors.
        if (exec.isError) failures.set(key, { step, message: exec.summary })
        else if (failures.get(key)?.step !== step) failures.delete(key)
      }
      logs.push({
        tool: tc.function.name,
        args: parsedArgs,
        result: exec.summary,
        ...(exec.isError ? { isError: true } : {}),
      })
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(exec.output),
      })
    }
  }

  const lastFailure = [...failures.values()].at(-1)?.message
  throw new Error(i18n.t('aiClient.limit', { value: lastFailure ? `。${lastFailure}` : '' }))
}
