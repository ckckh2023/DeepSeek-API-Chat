import { isWebApp } from '../../../app/platform.js'
import { createId } from '../../../utils/id.js'
import { getVisibleMessages, normalizeSession } from '../branches.js'
import { describeReply } from '../describe.js'
import { BackupError } from '../history/errors.js'
import { toLocalSession } from '../history/toLocal.js'
import { getReplyText } from '../reply.js'
import type { Message, Session } from '../types.js'
import { failShare } from './errors.js'
import { requestShareContent, requestSharedSnapshot } from './request.js'
import { toSessionFile } from './schema.js'
import { isShareCode, readShareSnapshot, type SharedMessage, type ShareSnapshot } from './snapshotSchema.js'
import { formatSnapshotLink, getShareOrigin, parseShareId, parseSnapshotLink } from './url.js'

/**
 * 各端支持本站分享链接，原生客户端也支持 DeepSeek 分享链接。
 */
export const importSharedChat = async (input: string): Promise<Session> => {
  const value = input.trim()
  const link = parseSnapshotLink(value)
  if (link) {
    return importShareSnapshot(link.origin, link.code)
  }
  const shareId = parseShareId(value)
  if (isWebApp()) {
    return failShare(shareId ? 'shareImportWebUnsupported' : 'shareImportInvalidInput')
  }
  if (!shareId) {
    return failShare('shareImportInvalidInput')
  }
  const payload = await requestShareContent(shareId)
  const file = toSessionFile(payload, createId())
  try {
    return toLocalSession(file).session
  } catch (error) {
    if (error instanceof BackupError) {
      failShare('shareImportInvalidData')
    }
    throw error
  }
}

const toSharedMessage = (message: Message): SharedMessage => {
  const { role, createdAt } = message
  if (role === 'user') {
    return { role, content: message.content, details: { createdAt, files: message.files } }
  }
  const { model, thinking, search, status, stopReason, stopDetails, usage } = message
  const blocks =
    stopReason === 'refusal'
      ? message.blocks.filter((block) => block.type === 'text' && block.isTemplate)
      : message.blocks
  return {
    role,
    content: getReplyText({ ...message, blocks }),
    details: {
      createdAt,
      model,
      thinking,
      search,
      status,
      blocks,
      stopReason,
      stopDetails,
      usage,
      errorText: status === 'error' && message.error ? describeReply(message)?.text : undefined,
    },
  }
}

const getMessagesForShare = (session: Session, messageId?: string): Message[] => {
  const path = getVisibleMessages(session)
  if (messageId === undefined) {
    return path
  }
  const index = path.findIndex((message) => message.id === messageId)
  if (index < 0) {
    return failShare('sharePublishFailed')
  }
  const includesReply = path[index].role === 'user' && path[index + 1]?.role === 'assistant'
  return path.slice(0, index + (includesReply ? 2 : 1))
}

/** 生成当前分支的快照，返回可访问的分享链接。 */
export const publishSharedChat = async (session: Session, messageId?: string): Promise<string> => {
  const messages = getMessagesForShare(session, messageId)
  const lastMessage = messages.at(-1)
  if (
    lastMessage?.role === 'assistant' &&
    (lastMessage.status === 'pending' || lastMessage.status === 'streaming')
  ) {
    return failShare('sharePublishReplyInProgress')
  }
  const snapshot =
    readShareSnapshot({
      version: 1,
      session: {
        title: session.title || null,
        createdAt: session.createdAt,
        updatedAt: messageId === undefined ? session.updatedAt : lastMessage?.createdAt,
        messages: messages.map(toSharedMessage),
      },
    }) ?? failShare('sharePublishEmpty')

  const origin = getShareOrigin()
  const { status, payload } = await requestSharedSnapshot(origin, '/shares', snapshot).catch(() =>
    failShare('sharePublishFailed')
  )
  if (status === 429) {
    return failShare('sharePublishCooldown')
  }
  if (status === 413) {
    return failShare('sharePublishTooLarge')
  }
  const result = payload as { code?: unknown } | null | undefined
  if (status === 201 && typeof result?.code === 'string' && isShareCode(result.code)) {
    return formatSnapshotLink(result.code, origin)
  }
  return failShare('sharePublishFailed')
}

/** 公开分享页和本地导入共用读取及校验。 */
const fetchSharedSnapshot = async (origin: string, code: string) => {
  const { status, payload } = await requestSharedSnapshot(origin, `/shares/${code}`).catch(
    (error: unknown) =>
      failShare(
        error instanceof SyntaxError ? 'shareImportInvalidData' : 'shareImportNetworkFailed'
      )
  )
  if (status === 404) {
    return failShare('shareImportNotFound')
  }
  if (status !== 200) {
    return failShare('shareImportNetworkFailed')
  }

  return readShareSnapshot(payload) ?? failShare('shareImportInvalidData')
}

/** 用会话内的新标识还原消息。早期分享沿用纯文本格式。 */
const restoreSharedMessage = (
  message: SharedMessage,
  id: string,
  fallbackTime: number
): Message => {
  const { role, content, details } = message
  const base = { id, createdAt: details?.createdAt ?? fallbackTime }
  if (role === 'user') {
    return {
      ...base,
      role,
      content,
      files:
        message.details?.files.map((file, index) => ({
          ...file,
          id: `${id}-file-${index}`,
          serverId: null,
        })) ?? [],
    }
  }
  const detail = message.details
  if (detail) {
    const { errorText, blocks, ...reply } = detail
    return {
      ...base,
      ...reply,
      role,
      prefix: false,
      blocks: errorText
        ? [
            ...blocks.filter((block) => block.type !== 'text' || !block.isTemplate),
            { type: 'text', text: errorText, isTemplate: true },
          ]
        : blocks,
    }
  }
  return {
    ...base,
    role,
    model: null,
    thinking: false,
    search: false,
    prefix: false,
    status: 'done',
    blocks: [{ type: 'text', text: content }],
  }
}

const restoreSharedSession = (
  { session }: ShareSnapshot,
  id: string,
  fallbackTime: number
): Session => ({
  id,
  title: session.title ?? '',
  createdAt: session.createdAt ?? fallbackTime,
  updatedAt: session.updatedAt ?? fallbackTime,
  messages: session.messages.map((message, index) =>
    restoreSharedMessage(message, `${id}-${index + 1}`, fallbackTime)
  ),
})

export const readSharedChat = async (origin: string, code: string): Promise<Session> =>
  restoreSharedSession(await fetchSharedSnapshot(origin, code), code, 0)

const importShareSnapshot = async (origin: string, code: string): Promise<Session> => {
  const snapshot = await fetchSharedSnapshot(origin, code)
  return normalizeSession(restoreSharedSession(snapshot, createId(), Date.now()))
}
