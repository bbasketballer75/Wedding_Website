import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import sharp from 'sharp'
import catalog from '../rebuild/src/app/seo/routeMeta.json' with { type: 'json' }

const run = promisify(execFile)
const script = fileURLToPath(new URL('./verify-deployed-site.mjs', import.meta.url))
const home = catalog.routes.find(route => route.path === '/')
const canonical = new URL(home.canonicalPath, catalog.siteUrl)
const image = new URL(home.ogImage, catalog.siteUrl)
const poster = await readFile(new URL(`../rebuild/public${image.pathname}`, import.meta.url))
const { width, height, mediaType } = await sharp(poster).metadata()
const tiny = await sharp(poster).resize(10, 10).png().toBuffer()
const sitemap = ['/', '/film', '/gallery', '/guestbook', '/upload']
  .map(path => `<loc>${new URL(path, catalog.siteUrl)}</loc>`)
  .join('')

async function verifyFixture(overrides = {}) {
  const {
    imageUrl = image.href,
    declaredWidth = width,
    body = poster,
    type = mediaType,
    status = 200,
    extra = '',
    bodyHtml = '',
    csp = "default-src 'self'",
  } = overrides
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-cache,no-store,must-revalidate')
    switch (req.url) {
      case '/':
        res.setHeader('Cache-Control', 'public,max-age=0,must-revalidate')
        res.setHeader('Content-Security-Policy', csp)
        res.setHeader('Content-Security-Policy-Report-Only', "default-src 'self'")
        return res.end(`<!doctype html><head>
          <link href="${canonical}" rel="canonical"><meta property="og:url" content="${canonical}">
          <meta name="twitter:url" content="${canonical}">
          <meta property="og:image" content="${imageUrl}"><meta name="twitter:image" content="${imageUrl}">
          <meta property="og:image:width" content="${declaredWidth}"><meta property="og:image:height" content="${height}">
          <link rel="stylesheet" href="/assets/example.css">${extra}</head><body>${bodyHtml}</body>`)
      case '/admin/login':
      case '/sw.js':
        return res.end()
      case '/robots.txt':
        return res.end(`Sitemap: ${new URL('/sitemap.xml', catalog.siteUrl)}`)
      case '/sitemap.xml':
        return res.end(sitemap)
      case '/manifest.webmanifest':
        res.setHeader('Content-Type', 'application/manifest+json')
        return res.end()
      case '/assets/example.css':
        res.setHeader('Cache-Control', 'public,max-age=31536000,immutable')
        return res.end()
      case image.pathname + image.search:
        res.statusCode = status
        res.setHeader('Content-Type', type)
        return res.end(body)
      default:
        res.statusCode = 404
        return res.end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    return await run(process.execPath, [script], {
      env: { ...process.env, VITE_SITE_URL: `http://127.0.0.1:${server.address().port}` },
    })
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('verifies raw crawler tags, decodes the shared poster and checks deployment headers', async () => {
  const { stdout } = await verifyFixture()
  assert.match(stdout, /Shared image decoded successfully/)
  assert.match(stdout, /Deployed site verification passed/)
})

test('accepts unrelated hosts and URLs that only mention the retired domain in a path or query', async () => {
  const { stdout } = await verifyFixture({
    extra: '<meta property="og:see_also" content="https://austinandjordyn.com.example.test/">',
    bodyHtml: `<a href="https://notaustinandjordyn.com/">Archive</a>
      <img src="/archive/austinandjordyn.com">
      <img srcset="https://example.test/path,https://austinandjordyn.com/asset 1x, /large.png 2x">
      <a href="https://example.test/?from=https://austinandjordyn.com/">Origin</a>`,
  })
  assert.match(stdout, /Deployed site verification passed/)
})

for (const [name, overrides, errors] of [
  [
    'retired hostname in body links',
    { bodyHtml: '<a href="https://AUSTINANDJORDYN.COM.:443/archive/">Old site</a>' },
    [/FAIL: Root HTML.*retired/],
  ],
  [
    'retired subdomain in metadata',
    { extra: '<meta property="og:see_also" content="//archive.AUSTINANDJORDYN.COM/">' },
    [/FAIL: Root HTML.*retired/],
  ],
  [
    'retired hostname in nested JSON-LD',
    {
      extra: String.raw`<script type="application/ld+json">{"@graph":[{"sameAs":["https:\/\/old.AUSTINANDJORDYN.COM/"]}]}</script>`,
    },
    [/FAIL: Root HTML.*retired/],
  ],
  [
    'retired hostname in a responsive image candidate',
    { bodyHtml: '<img srcset="/small.png 1x,//images.AUSTINANDJORDYN.COM/large.png 2x">' },
    [/FAIL: Root HTML.*retired/],
  ],
  [
    'retired social URL in both cards',
    { imageUrl: new URL('/images/og-image.webp', catalog.siteUrl).href },
    [/FAIL: og:image expected/, /FAIL: twitter:image expected/],
  ],
  [
    'duplicate canonical',
    { extra: `<link rel="canonical" href="${canonical}">` },
    [/FAIL: canonical expected/],
  ],
  ['incorrect raw width', { declaredWidth: width + 1 }, [/FAIL: og:image:width expected/]],
  [
    'incorrect served dimensions',
    { body: tiny },
    [/FAIL: Shared image expected .*received png 10×10/],
  ],
  [
    'HTML fallback for a missing poster',
    { body: '<html>fallback', type: 'text/html' },
    [/FAIL: Shared image expected HTTP 200 .*received 200 text\/html/],
  ],
  ['missing poster', { status: 404 }, [/returned HTTP 404/]],
  [
    'truncated poster with a recognizable header',
    { body: poster.subarray(0, 200) },
    [/FAIL: Shared image \/images\//],
  ],
  [
    'unsafe deployment CSP',
    { csp: "default-src 'self'; script-src 'unsafe-eval'" },
    [/FAIL: \/ content-security-policy excludes 'unsafe-eval'/],
  ],
]) {
  test(`rejects ${name}`, async () => {
    await assert.rejects(verifyFixture(overrides), error => {
      assert.equal(error.code, 1)
      for (const pattern of errors) assert.match(error.stderr, pattern)
      return true
    })
  })
}
