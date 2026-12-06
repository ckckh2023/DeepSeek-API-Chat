import { readOutputBlock } from '../../api/parseEvent.js'
import type {
  ChatModel,
  MessageUsage,
  ServerToolBlock,
  ServerToolInput,
  StopDetails,
  StopReason,
  TextBlock,
} from '../../api/types.js'

type SharedFile = { name: string; size: number; isImage: boolean; mimeType: string }
type SharedBlock =
  | (TextBlock & { isTemplate?: boolean })
  | {
      type: 'thinking'
      thinking: string
      startedAt?: number
      endedAt?: number
      elapsedSeconds?: number
    }
  | ServerToolBlock
type SharedReply = {
  createdAt: number
  model: ChatModel | null
  thinking?: boolean
  search?: boolean
  status: 'done' | 'stopped' | 'error' | 'pending' | 'streaming'
  blocks: SharedBlock[]
  stopReason?: StopReason
  stopDetails?: StopDetails
  usage?: MessageUsage
  errorText?: string
}

export type SharedMessage =
  | { role: 'user'; content: string; details?: { createdAt: number; files: SharedFile[] } }
  | { role: 'assistant'; content: string; details?: SharedReply }

export type ShareSnapshot = {
  version: 1
  session: {
    title: string | null
    createdAt?: number
    updatedAt?: number
    messages: SharedMessage[]
  }
}

export const isShareCode = (code: string) => /^[a-f0-9]{32}$/.test(code)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined

const flag = (value: unknown) => (typeof value === 'boolean' ? value : undefined)
const text = (value: unknown) => (typeof value === 'string' ? value : null)

const readToolInput = (input: ServerToolInput): ServerToolInput => {
  switch (input.action) {
    case 'search':
      return { action: input.action, query: text(input.query) ?? undefined, queries: input.queries }
    case 'find_in_page':
      return { action: input.action, url: input.url, pattern: input.pattern }
    default:
      return { action: input.action, url: input.url }
  }
}

/** 分享只保留可展示的内容和元数据。服务端签名、加密结果和本地请求信息不会出现在快照中。 */
const readShareBlock = (input: unknown): SharedBlock | null => {
  if (!isRecord(input)) {
    return null
  }
  const block = readOutputBlock(input)
  if (!block) {
    return null
  }
  switch (block.type) {
    case 'text':
      return {
        type: block.type,
        text: block.text,
        isTemplate: flag(input.isTemplate),
        citations: block.citations?.map((citation) => ({
          type: citation.type,
          url: citation.url,
          title: citation.title ?? null,
          cited_text: text(citation.cited_text) ?? '',
          encrypted_index: '',
        })),
      }
    case 'thinking':
      return {
        type: block.type,
        thinking: block.thinking,
        startedAt: number(input.startedAt),
        endedAt: number(input.endedAt),
        elapsedSeconds: number(input.elapsedSeconds),
      }
    case 'server_tool_use':
      return {
        type: block.type,
        id: block.id,
        name: block.name,
        input: readToolInput(block.input),
        kind: block.kind,
        caller: { type: 'direct' },
      }
    case 'web_search_tool_result':
      return {
        type: block.type,
        kind: block.kind,
        tool_use_id: block.tool_use_id,
        content: block.content.map((result) =>
          result.type === 'web_search_result'
            ? {
                type: result.type,
                url: result.url,
                title: result.title,
                image_url: text(result.image_url) ?? undefined,
                snippet: result.snippet ?? '',
                site_name: result.site_name ?? null,
                site_icon: result.site_icon ?? null,
                page_age: result.page_age ?? null,
                encrypted_content: '',
              }
            : { type: result.type, error_code: 'unavailable' }
        ),
      }
    case 'web_fetch_tool_result': {
      const { type, kind, tool_use_id, content } = block
      return {
        type,
        kind,
        tool_use_id,
        content:
          content.type === 'web_fetch_result'
            ? {
                type: content.type,
                url: content.url,
                content: {
                  type: 'document',
                  source: { type: 'text', media_type: 'text/plain', data: '' },
                  title: content.content.title ?? null,
                },
                published_at: content.published_at ?? null,
              }
            : {
                type: content.type,
                error_code:
                  content.error_code === 'url_not_accessible' ||
                  content.error_code === 'url_not_allowed'
                    ? content.error_code
                    : 'unavailable',
              },
      }
    }
    default:
      return null
  }
}

const readFile = (input: unknown): SharedFile | null => {
  if (!isRecord(input) || typeof input.name !== 'string' || typeof input.isImage !== 'boolean') {
    return null
  }
  const size = number(input.size)
  return size === undefined
    ? null
    : { name: input.name, size, isImage: input.isImage, mimeType: text(input.mimeType) ?? '' }
}

const readUsage = (input: unknown): MessageUsage | undefined => {
  if (!isRecord(input)) {
    return undefined
  }
  const inputTokens = number(input.input_tokens)
  const outputTokens = number(input.output_tokens)
  const cacheWrite = number(input.cache_creation_input_tokens)
  const cacheRead = number(input.cache_read_input_tokens)
  if (
    inputTokens === undefined ||
    outputTokens === undefined ||
    cacheWrite === undefined ||
    cacheRead === undefined
  ) {
    return undefined
  }
  const tool = isRecord(input.server_tool_use) ? input.server_tool_use : null
  const searches = number(tool?.web_search_requests)
  const toolSearch = number(tool?.tool_search)
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cache_creation_input_tokens: cacheWrite,
    cache_read_input_tokens: cacheRead,
    server_tool_use:
      searches === undefined || toolSearch === undefined
        ? undefined
        : { web_search_requests: searches, tool_search: toolSearch },
  }
}

const readReply = (input: Record<string, unknown>, createdAt: number): SharedReply | null => {
  const { status, model, stopReason } = input
  if (
    (status !== 'done' &&
      status !== 'stopped' &&
      status !== 'error' &&
      status !== 'pending' &&
      status !== 'streaming') ||
    !Array.isArray(input.blocks)
  ) {
    return null
  }
  const blocks: SharedBlock[] = []
  for (const block of input.blocks) {
    const parsed = readShareBlock(block)
    if (!parsed) {
      return null
    }
    blocks.push(parsed)
  }
  return {
    createdAt,
    model: model === 'deepseek-flash' || model === 'deepseek-v4-pro' ? model : null,
    thinking: flag(input.thinking),
    search: flag(input.search),
    status: status === 'streaming' || status === 'pending' ? 'stopped' : status,
    blocks,
    stopReason:
      stopReason === 'end_turn' ||
      stopReason === 'max_tokens' ||
      stopReason === 'tool_use' ||
      stopReason === 'refusal'
        ? stopReason
        : undefined,
    stopDetails:
      isRecord(input.stopDetails) && input.stopDetails.type === 'refusal'
        ? { type: 'refusal', category: null, explanation: null }
        : undefined,
    usage: readUsage(input.usage),
    errorText: text(input.errorText) ?? undefined,
  }
}

const readMessage = (input: unknown, index: number): SharedMessage | null => {
  const role = index % 2 === 0 ? 'user' : 'assistant'
  if (!isRecord(input) || input.role !== role || typeof input.content !== 'string') {
    return null
  }
  const { content, details } = input
  if (details === undefined) {
    return { role, content }
  }
  if (!isRecord(details)) {
    return null
  }
  const createdAt = number(details.createdAt)
  if (createdAt === undefined) {
    return null
  }
  if (role === 'assistant') {
    const reply = readReply(details, createdAt)
    return reply && { role, content, details: reply }
  }
  if (!Array.isArray(details.files)) {
    return null
  }
  const files: SharedFile[] = []
  for (const file of details.files) {
    const parsed = readFile(file)
    if (!parsed) {
      return null
    }
    files.push(parsed)
  }
  return { role, content, details: { createdAt, files } }
}

export const readShareSnapshot = (value: unknown): ShareSnapshot | null => {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.session)) {
    return null
  }
  const { title, messages, createdAt, updatedAt } = value.session
  if ((typeof title !== 'string' && title !== null) || !Array.isArray(messages)) {
    return null
  }

  const sharedMessages: SharedMessage[] = []
  for (const [index, input] of messages.entries()) {
    const message = readMessage(input, index)
    if (!message) {
      return null
    }
    sharedMessages.push(message)
  }
  if (
    !sharedMessages.some(
      (message) =>
        message.content.trim() ||
        (message.role === 'user' ? message.details?.files.length : message.details?.blocks.length)
    )
  ) {
    return null
  }
  return {
    version: 1,
    session: {
      title,
      createdAt: number(createdAt),
      updatedAt: number(updatedAt),
      messages: sharedMessages,
    },
  }
}
