import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { parse } from 'parse5'
import sharp from 'sharp'
import catalog from '../rebuild/src/app/seo/routeMeta.json' with { type: 'json' }

dotenv.config({ quiet: true })
const target = process.env.VITE_SITE_URL?.trim()
if (!target) {
  console.error('VITE_SITE_URL is required to verify the deployed site.')
  process.exit(1)
}

const home = catalog.routes.find(route => route.path === '/')
const canonical = new URL(home.canonicalPath, catalog.siteUrl).href
const socialImage = new URL(home.ogImage, catalog.siteUrl)
const retiredDomain = 'austinandjordyn.com'

function check(condition, message) {
  if (condition) console.log(`OK: ${message}`)
  else {
    console.error(`FAIL: ${message}`)
    process.exitCode = 1
  }
}

async function request(path, method = 'GET') {
  const response = await fetch(new URL(path, target), { method })
  if (!response.ok) throw new Error(`${method} ${path} returned HTTP ${response.status}`)
  return response
}

function headTags(head, tagName) {
  return head.childNodes
    .filter(node => node.tagName === tagName)
    .map(node => Object.fromEntries(node.attrs.map(({ name, value }) => [name, value])))
}

function linksWithRel(links, rel) {
  return links.filter(link => link.rel?.toLowerCase().split(/\s+/).includes(rel))
}

function usesRetiredHost(value) {
  const host = URL.parse(value, canonical)?.hostname.toLowerCase().replace(/\.$/, '')
  return host === retiredDomain || host?.endsWith(`.${retiredDomain}`)
}

function srcsetUsesRetiredHost(value) {
  // A comma inside a URL is valid. Descriptors end at a comma, or a URL token
  // ending in a comma can introduce the next candidate without a descriptor.
  let rest = value
  let match
  while ((match = /^[,\s]*([^,\s]\S*)/.exec(rest))) {
    const url = match[1]
    if (usesRetiredHost(url.replace(/,+$/, ''))) return true
    rest = rest.slice(match[0].length)
    if (!url.endsWith(',')) {
      const comma = rest.indexOf(',')
      if (comma < 0) break
      rest = rest.slice(comma + 1)
    }
  }
  return false
}

function jsonUsesRetiredHost(value) {
  if (typeof value === 'string') return usesRetiredHost(value)
  return (
    value &&
    typeof value === 'object' &&
    Object.entries(value).some(([key, child]) => usesRetiredHost(key) || jsonUsesRetiredHost(child))
  )
}

function hasRetiredReference(node) {
  const attrs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]))
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'srcset' || name === 'imagesrcset') {
      if (srcsetUsesRetiredHost(value)) return true
    } else if (name === 'ping' || name === 'itemtype') {
      if (value.split(/\s+/).some(usesRetiredHost)) return true
    } else if (usesRetiredHost(value)) return true
  }
  if (node.tagName === 'meta' && attrs['http-equiv']?.toLowerCase() === 'refresh') {
    const destination = attrs.content?.match(/^[\d.]+\s*[;,]\s*(?:url\s*=\s*)?["']?([^"']+)/i)?.[1]
    if (destination && usesRetiredHost(destination)) return true
  }
  if (
    node.tagName === 'script' &&
    attrs.type?.split(';')[0].trim().toLowerCase() === 'application/ld+json'
  ) {
    const json = node.childNodes.map(child => child.value).join('')
    if (jsonUsesRetiredHost(JSON.parse(json))) return true
  }
  return (node.content?.childNodes ?? node.childNodes ?? []).some(hasRetiredReference)
}

function expectValue(values, expected, label) {
  check(
    values.length === 1 && values[0] === expected,
    `${label} expected ${expected}, received ${JSON.stringify(values)}`
  )
}

function expectMeta(tags, name, expected) {
  const values = tags
    .filter(tag => tag.property === name || (name.startsWith('twitter:') && tag.name === name))
    .map(tag => tag.content)
  expectValue(values, expected, name)
}

async function verifySocialImage(tags) {
  const asset = new URL(`../rebuild/public${socialImage.pathname}`, import.meta.url)
  const expected = await sharp(fileURLToPath(asset)).metadata()
  for (const dimension of ['width', 'height']) {
    expectMeta(tags, `og:image:${dimension}`, String(expected[dimension]))
  }

  const response = await request(socialImage.pathname + socialImage.search)
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  check(
    response.status === 200 && type === expected.mediaType,
    `Shared image expected HTTP 200 ${expected.mediaType}, received ${response.status} ${type}`
  )
  const image = sharp(Buffer.from(await response.arrayBuffer()))
  const actual = await image.metadata()
  const matches =
    actual.format === expected.format &&
    actual.width === expected.width &&
    actual.height === expected.height
  check(
    matches,
    `Shared image expected ${expected.format} ${expected.width}×${expected.height}, received ${actual.format} ${actual.width}×${actual.height}`
  )
  if (matches) {
    await image.raw().toBuffer()
    console.log('OK: Shared image decoded successfully.')
  }
}

async function main() {
  console.log(`Verifying deployed site at ${target}`)
  const [root, admin, robots, sitemap, manifest, sw] = await Promise.all([
    request('/'),
    request('/admin/login'),
    request('/robots.txt'),
    request('/sitemap.xml'),
    request('/manifest.webmanifest', 'HEAD'),
    request('/sw.js', 'HEAD'),
  ])
  check(admin.ok, '/admin/login responds successfully.')
  const html = await root.text()
  const document = parse(html)
  const rootElement = document.childNodes.find(node => node.tagName === 'html')
  const head = rootElement.childNodes.find(node => node.tagName === 'head')
  const links = headTags(head, 'link')
  const tags = headTags(head, 'meta')
  expectValue(
    linksWithRel(links, 'canonical').map(link => link.href),
    canonical,
    'canonical'
  )
  for (const [name, value] of [
    ['og:url', canonical],
    ['twitter:url', canonical],
    ['og:image', socialImage.href],
    ['twitter:image', socialImage.href],
  ]) {
    expectMeta(tags, name, value)
  }
  check(
    !hasRetiredReference(rootElement),
    'Root HTML is free of references to the retired hostname.'
  )
  const sitemapUrl = new URL('/sitemap.xml', catalog.siteUrl)
  check(
    (await robots.text()).includes(`Sitemap: ${sitemapUrl.href}`),
    `robots.txt points to ${sitemapUrl.href}`
  )
  const xml = await sitemap.text()
  for (const route of ['/', '/film', '/gallery', '/guestbook', '/upload']) {
    check(
      xml.includes(`<loc>${new URL(route, catalog.siteUrl).href}</loc>`),
      `sitemap.xml includes ${route}`
    )
  }

  function header(response, key, fragment) {
    const value = response.headers.get(key)
    check(
      value?.includes(fragment),
      `${new URL(response.url).pathname} ${key} expects ${fragment}, received ${value}`
    )
  }

  header(root, 'cache-control', 'max-age=0')
  for (const name of ['content-security-policy', 'content-security-policy-report-only']) {
    header(root, name, "default-src 'self'")
    check(!root.headers.get(name)?.includes("'unsafe-eval'"), `/ ${name} excludes 'unsafe-eval'`)
  }
  const cssPath = linksWithRel(links, 'stylesheet').find(link =>
    /^\/assets\/.+\.css$/.test(link.href)
  )?.href
  check(cssPath, 'Root HTML references a bundled stylesheet.')
  if (cssPath)
    header(await request(cssPath, 'HEAD'), 'cache-control', 'public,max-age=31536000,immutable')
  header(manifest, 'content-type', 'application/manifest+json')
  for (const response of [manifest, sw, robots, sitemap]) {
    header(response, 'cache-control', 'no-cache,no-store,must-revalidate')
  }

  try {
    await verifySocialImage(tags)
  } catch (error) {
    throw new Error(`Shared image ${socialImage.pathname}: ${error.message}`, { cause: error })
  }
  if (!process.exitCode) console.log('Deployed site verification passed.')
}

main().catch(error => {
  console.error(`FAIL: ${error.message}`)
  process.exitCode = 1
})
