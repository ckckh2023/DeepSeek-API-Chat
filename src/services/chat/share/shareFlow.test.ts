import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AssistantMessage, Session, UserMessage } from '../types.js'
import { importSharedChat, publishSharedChat } from './index.js'

const transport = vi.hoisted(() => {
  vi.stubGlobal('__API_ORIGIN__', 'https://api.deepseek.com')
  return {
    platform: 'web',
    browser: vi.fn(),
    tauri: vi.fn(),
    capacitor: vi.fn(),
    capacitorGet: vi.fn(),
  }
})

vi.mock('../../../app/platform.js', () => ({
  isTauri: () => transport.platform === 'tauri',
  isCapacitor: () => transport.platform === 'capacitor',
  isWebApp: () => transport.platform === 'web',
}))
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: transport.tauri }))
vi.mock('@capacitor/core', () => ({
  CapacitorHttp: { request: transport.capacitor, get: transport.capacitorGet },
}))

const code = '0123456789abcdef0123456789abcdef'
const chat: Session = {
  id: 'local-chat',
  title: '跨端分享',
  createdAt: 1,
  updatedAt: 1,
  messages: [{ id: 'message', role: 'user', content: '同一份对话', files: [], createdAt: 1 }],
}
const snapshot = {
  version: 1,
  session: { title: chat.title, messages: [{ role: 'user', content: '同一份对话' }] },
}
const publishedSnapshot = {
  ...snapshot,
  session: {
    title: chat.title,
    createdAt: 1,
    updatedAt: 1,
    messages: [{ role: 'user', content: '同一份对话', details: { createdAt: 1, files: [] } }],
  },
}

const prompt = (id: string, selectedChildId: string): UserMessage => ({
  id,
  role: 'user',
  content: id,
  files: [],
  createdAt: 1,
  selectedChildId,
})
const reply = (id: string, parentId: string, selectedChildId?: string): AssistantMessage => ({
  id,
  parentId,
  selectedChildId,
  role: 'assistant',
  blocks: [{ type: 'text', text: id }],
  status: 'done',
  model: null,
  createdAt: 1,
  prefix: false,
})
const branchedChat: Session = {
  ...chat,
  rootMessageId: 'first prompt',
  messages: [
    prompt('first prompt', 'selected reply'),
    reply('hidden reply', 'first prompt'),
    reply('selected reply', 'first prompt', 'next prompt'),
    { ...prompt('next prompt', 'next reply'), parentId: 'selected reply' },
    reply('next reply', 'next prompt'),
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('sharing across clients', () => {
  it.each([
    [undefined, branchedChat, ['first prompt', 'selected reply', 'next prompt', 'next reply']],
    ['first prompt', branchedChat, ['first prompt', 'selected reply']],
    ['selected reply', branchedChat, ['first prompt', 'selected reply']],
    ['next prompt', branchedChat, ['first prompt', 'selected reply', 'next prompt', 'next reply']],
    ['message', chat, ['同一份对话']],
  ])('shares the visible conversation through %s', async (messageId, session, contents) => {
    transport.platform = 'web'
    vi.stubGlobal('window', { location: new URL('https://share.btir.online') })
    vi.stubGlobal('fetch', transport.browser)
    transport.browser.mockResolvedValueOnce(Response.json({ code }, { status: 201 }))
    await publishSharedChat(session, messageId)

    const [url, request] = transport.browser.mock.calls[0]
    expect(url).toBe('/shares')
    expect(request.method).toBe('POST')
    const payload = JSON.parse(request.body)
    expect(payload.session.title).toBe(session.title)
    expect(payload.session.messages.map(({ content }: { content: string }) => content)).toEqual(
      contents
    )
  })

  it.each(['pending', 'streaming'] as const)('waits before sharing a %s reply', async (status) => {
    transport.platform = 'web'
    vi.stubGlobal('window', { location: new URL('https://share.btir.online') })
    vi.stubGlobal('fetch', transport.browser)
    const session = {
      ...branchedChat,
      messages: branchedChat.messages.map((message) =>
        message.role === 'assistant' && message.id === 'next reply'
          ? { ...message, status }
          : message
      ),
    }
    await expect(publishSharedChat(session, 'next prompt')).rejects.toMatchObject({
      key: 'sharePublishReplyInProgress',
    })
    expect(transport.browser).not.toHaveBeenCalled()
    expect(transport.tauri).not.toHaveBeenCalled()
    expect(transport.capacitor).not.toHaveBeenCalled()
  })

  it('does not share a message outside the selected branch', async () => {
    await expect(publishSharedChat(branchedChat, 'hidden reply')).rejects.toMatchObject({
      key: 'sharePublishFailed',
    })
    expect(transport.browser).not.toHaveBeenCalled()
    expect(transport.tauri).not.toHaveBeenCalled()
    expect(transport.capacitor).not.toHaveBeenCalled()
  })

  it.each([
    ['web', 'https://example.com/chat/', 'https://share.btir.online'],
    ['web', 'file:///tmp/chat/index.html', 'https://share.btir.online'],
    ['web', 'http://127.0.0.1:8788', ''],
    ['web', 'https://share-test.deepseek-api-chat-8ln.pages.dev', ''],
    ['tauri', 'https://tauri.localhost', 'https://share.btir.online'],
    ['capacitor', 'https://localhost', 'https://share.btir.online'],
    ['capacitor', 'capacitor://localhost', 'https://share.btir.online'],
  ])('publishes and imports shares on %s at %s', async (platform, location, origin) => {
    transport.platform = platform
    vi.stubGlobal('window', { location: new URL(location) })
    vi.stubGlobal('fetch', transport.browser)

    if (platform === 'capacitor') {
      transport.capacitor
        .mockResolvedValueOnce({ status: 201, data: { code } })
        .mockResolvedValueOnce({ status: 200, data: JSON.stringify(snapshot) })
    } else {
      const fetch = platform === 'tauri' ? transport.tauri : transport.browser
      fetch
        .mockResolvedValueOnce(Response.json({ code }, { status: 201 }))
        .mockResolvedValueOnce(Response.json(snapshot))
    }

    const link = await publishSharedChat(chat)
    expect(link).toBe(`${origin || new URL(location).origin}/share/${code}`)
    const imported = await importSharedChat(link)
    expect(imported.id).not.toBe(chat.id)
    expect(imported.title).toBe(chat.title)
    expect(imported.messages[0]).toMatchObject({ role: 'user', content: '同一份对话' })

    if (platform === 'capacitor') {
      expect(transport.capacitor).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          url: `${origin}/shares`,
          method: 'POST',
          data: publishedSnapshot,
        })
      )
      expect(transport.capacitor).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ url: `${origin}/shares/${code}`, method: 'GET' })
      )
      expect(transport.browser).not.toHaveBeenCalled()
    } else {
      const fetch = platform === 'tauri' ? transport.tauri : transport.browser
      expect(fetch).toHaveBeenNthCalledWith(
        1,
        `${origin}/shares`,
        expect.objectContaining({ method: 'POST', body: JSON.stringify(publishedSnapshot) })
      )
      expect(fetch).toHaveBeenNthCalledWith(
        2,
        `${origin}/shares/${code}`,
        expect.objectContaining({ method: 'GET' })
      )
    }
  })

  it('round-trips native reply blocks and timestamps while removing private fields', async () => {
    transport.platform = 'web'
    vi.stubGlobal('window', { location: new URL('https://share.btir.online') })
    vi.stubGlobal('fetch', transport.browser)
    const usage = {
      input_tokens: 7,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 3,
      output_tokens: 12,
    }
    const source = {
      type: 'web_search_result_location' as const,
      title: 'Source',
      url: 'https://example.com/source',
      cited_text: 'Answer',
      encrypted_index: 'private index',
    }
    const native: Session = {
      ...chat,
      updatedAt: 44,
      messages: [
        {
          ...prompt('question', 'answer'),
          files: [
            {
              id: 'local-file',
              serverId: 'private-id',
              name: 'notes.txt',
              size: 33,
              isImage: false,
              mimeType: 'text/plain',
            },
          ],
        },
        {
          ...reply('answer', 'question'),
          model: 'deepseek-flash',
          status: 'done',
          createdAt: 44,
          thinking: true,
          search: true,
          prefix: true,
          latestReminder: 'private reminder',
          usage,
          blocks: [
            {
              type: 'thinking',
              thinking: 'Reasoning',
              signature: 'private signature',
              elapsedSeconds: 2,
            },
            {
              type: 'server_tool_use',
              id: 'lookup',
              name: 'deepseek_web_search',
              input: { action: 'search', queries: ['query'] },
              kind: 'search',
              caller: { type: 'direct' },
            },
            {
              type: 'web_search_tool_result',
              tool_use_id: 'lookup',
              kind: 'search',
              content: [
                {
                  type: 'web_search_result',
                  title: 'Source',
                  url: source.url,
                  snippet: 'Snippet',
                  site_icon: null,
                  site_name: null,
                  encrypted_content: 'private result',
                  page_age: null,
                },
              ],
            },
            { type: 'text', text: 'Answer', citations: [source] },
          ],
        },
      ],
    }
    transport.browser.mockResolvedValueOnce(Response.json({ code }, { status: 201 }))
    const link = await publishSharedChat(native)
    const body = transport.browser.mock.calls[0][1].body
    expect(body).not.toContain('private')
    expect(body).not.toContain('local-file')
    transport.browser.mockResolvedValueOnce(new Response(body))
    const imported = await importSharedChat(link)
    expect(imported.updatedAt).toBe(44)
    expect(imported.messages[0]).toMatchObject({
      role: 'user',
      createdAt: 1,
      files: [{ name: 'notes.txt', size: 33, serverId: null }],
    })
    expect(imported.messages[1]).toMatchObject({
      createdAt: 44,
      model: 'deepseek-flash',
      thinking: true,
      search: true,
      prefix: false,
      usage,
      blocks: [
        { type: 'thinking', thinking: 'Reasoning', elapsedSeconds: 2 },
        { type: 'server_tool_use', input: { queries: ['query'] } },
        { type: 'web_search_tool_result', content: [{ snippet: 'Snippet' }] },
        {
          type: 'text',
          text: 'Answer',
          citations: [{ ...source, encrypted_index: '' }],
        },
      ],
    })
  })

  it('preserves native error statuses when the server returns a plain-text response', async () => {
    transport.platform = 'capacitor'
    transport.capacitor
      .mockResolvedValueOnce({ status: 429, data: 'Too many requests' })
      .mockResolvedValueOnce({ status: 404, data: 'Not found' })
    await expect(publishSharedChat(chat)).rejects.toMatchObject({ key: 'sharePublishCooldown' })
    await expect(
      importSharedChat(`https://share.btir.online/share/${code.toUpperCase()}`)
    ).rejects.toMatchObject({
      key: 'shareImportNotFound',
    })
    expect(transport.capacitor).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: `https://share.btir.online/shares/${code}` })
    )
  })

  it.each(['tauri', 'capacitor'])('still imports a DeepSeek link on %s', async (platform) => {
    transport.platform = platform
    const data = {
      data: {
        biz_data: {
          title: 'DeepSeek chat',
          messages: [
            { message_id: 1, role: 'USER', fragments: [{ type: 'REQUEST', content: 'Hello' }] },
          ],
        },
      },
    }
    transport.tauri.mockResolvedValueOnce(Response.json(data))
    transport.capacitorGet.mockResolvedValueOnce({ status: 200, data })

    const imported = await importSharedChat('https://chat.deepseek.com/share/ds-example')
    expect(imported.title).toBe('DeepSeek chat')
    expect(imported.messages[0]).toMatchObject({ role: 'user', content: 'Hello' })
    expect(transport.capacitor).not.toHaveBeenCalled()
  })

  it.each([
    ['an unrelated link', `https://share.btir.online.example.org/share/${code}`],
    ['a bare share ID', code],
  ])('rejects %s without sending a request', async (_description, input) => {
    transport.platform = 'web'
    vi.stubGlobal('window', { location: new URL('https://share.btir.online') })
    vi.stubGlobal('fetch', transport.browser)
    await expect(importSharedChat(input)).rejects.toMatchObject({ key: 'shareImportInvalidInput' })
    expect(transport.browser).not.toHaveBeenCalled()
  })
})
