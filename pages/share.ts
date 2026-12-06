import { isShareCode, readShareSnapshot } from '../src/services/chat/share/snapshotSchema.js'

const MAX_BODY_BYTES = 1024 * 1024
const MAX_WRITE_ATTEMPTS = 3
const SHARE_COOLDOWN_MS = 60_000
const SHARE_PATH = /^\/shares\/([^/]+)$/
const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
}

const preflight = (method: 'GET' | 'POST') =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': `${method}, OPTIONS`,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
    },
  })

const errorResponse = (status: number, error: string, headers?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { ...JSON_HEADERS, ...headers } })

const readJson = async (request: Request): Promise<{ value: unknown } | Response> => {
  const contentType = request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') {
    return errorResponse(415, 'unsupported_media_type')
  }
  if (!request.body) {
    return errorResponse(400, 'invalid_json')
  }

  const reader = request.body.getReader()
  const bytes = new Uint8Array(MAX_BODY_BYTES)
  let length = 0
  try {
    // 流式限制实际字节数，兼容没有 Content-Length 的请求。
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (length + chunk.value.byteLength > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return errorResponse(413, 'payload_too_large')
      }
      bytes.set(chunk.value, length)
      length += chunk.value.byteLength
    }
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(
      bytes.subarray(0, length)
    )
    return { value: JSON.parse(text) as unknown }
  } catch {
    return errorResponse(400, 'invalid_json')
  } finally {
    reader.releaseLock()
  }
}

const objectKey = (code: string) => `shares/${code}.json`

// 用条件写入预留冷却记录，防止同一 IP 并发创建。
const reserveShare = async (request: Request, bucket: R2Bucket): Promise<Response | undefined> => {
  const ip = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
  const key = `cooldowns/${hash}`

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const previous = await bucket.head(key)
    if (previous) {
      const remaining = previous.uploaded.getTime() + SHARE_COOLDOWN_MS - Date.now()
      if (remaining > 0) {
        return errorResponse(429, 'share_cooldown', {
          'Retry-After': String(Math.ceil(remaining / 1000)),
        })
      }
    }

    // 用 R2 的条件写入竞争同一个冷却记录，跨实例也只能有一个请求成功。
    const onlyIf = previous ? { etagMatches: previous.etag } : new Headers({ 'If-None-Match': '*' })
    if (await bucket.put(key, crypto.randomUUID(), { onlyIf })) {
      return
    }
  }
  return errorResponse(503, 'share_creation_unavailable')
}

const createShare = async (request: Request, env: Env): Promise<Response> => {
  const input = await readJson(request)
  if (input instanceof Response) {
    return input
  }

  const snapshot = readShareSnapshot(input.value)
  if (!snapshot) {
    return errorResponse(400, 'invalid_snapshot')
  }

  const blocked = await reserveShare(request, env.SHARES)
  if (blocked) {
    return blocked
  }

  const body = JSON.stringify(snapshot)
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const code = crypto.randomUUID().replaceAll('-', '')
    const key = objectKey(code)
    const object = await env.SHARES.put(key, body, {
      onlyIf: new Headers({ 'If-None-Match': '*' }),
      httpMetadata: { contentType: JSON_HEADERS['Content-Type'] },
    })
    if (object) {
      const index = await env.SHARE_INDEX.prepare('INSERT INTO shares (code, r2_key) VALUES (?, ?)')
        .bind(code, key)
        .run()
      if (!index.success) {
        return errorResponse(503, 'storage_unavailable')
      }
      return Response.json({ code }, { status: 201, headers: JSON_HEADERS })
    }
  }
  return errorResponse(503, 'share_creation_unavailable')
}

const getShare = async (code: string, env: Env): Promise<Response> => {
  const key = await env.SHARE_INDEX.prepare('SELECT r2_key FROM shares WHERE code = ?')
    .bind(code)
    .first<string>('r2_key')
  if (key === null) {
    return errorResponse(404, 'share_not_found')
  }
  const object = await env.SHARES.get(key)
  return object
    ? new Response(object.body, { headers: JSON_HEADERS })
    : errorResponse(404, 'share_not_found')
}

export const handleShareRequest: PagesFunction<Env> = async ({ request, env }) => {
  const { pathname } = new URL(request.url)
  try {
    if (pathname === '/shares') {
      if (request.method === 'OPTIONS') {
        return preflight('POST')
      }
      return request.method === 'POST'
        ? await createShare(request, env)
        : errorResponse(405, 'method_not_allowed', { Allow: 'POST, OPTIONS' })
    }

    const match = SHARE_PATH.exec(pathname)
    if (match && isShareCode(match[1])) {
      if (request.method === 'OPTIONS') {
        return preflight('GET')
      }
      return request.method === 'GET'
        ? await getShare(match[1], env)
        : errorResponse(405, 'method_not_allowed', { Allow: 'GET, OPTIONS' })
    }
    return errorResponse(404, 'share_not_found')
  } catch {
    return errorResponse(503, 'storage_unavailable')
  }
}
