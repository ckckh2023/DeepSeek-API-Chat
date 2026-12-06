import { isShareCode } from '../../../src/services/chat/share/snapshotSchema.js'

export const onRequestGet: PagesFunction<Env & { ASSETS: Fetcher }> = async ({
  env,
  params,
  request,
}) => {
  const code = typeof params.code === 'string' ? params.code.toLowerCase() : ''
  if (!isShareCode(code)) {
    return new Response('Share not found.', { status: 404 })
  }

  const asset = await env.ASSETS.fetch(new URL('/', request.url))
  if (!asset.ok) {
    return asset
  }
  const page = new Response(asset.body, asset)
  page.headers.set('Cache-Control', 'no-store')
  page.headers.set('Referrer-Policy', 'no-referrer')
  page.headers.set('X-Robots-Tag', 'noindex')
  return new HTMLRewriter()
    .on('head', {
      element: (head) => {
        head.prepend('<base href="/">', { html: true })
      },
    })
    .on('meta[name="viewport"]', {
      element: (meta) => {
        meta.setAttribute('content', 'width=device-width, initial-scale=1')
      },
    })
    .transform(page)
}
