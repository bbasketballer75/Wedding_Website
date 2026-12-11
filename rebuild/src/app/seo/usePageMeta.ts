import { useEffect } from 'react'
import { DEFAULT_SITE_URL, DEFAULT_SOCIAL_IMAGE, getSocialImageDimensions } from './socialImages'

/**
 * Per-route document metadata, matching the frozen app's SEOHead contract
 * (title template, robots wording, canonical and social tags) so text parity is
 * possible on shell routes. Wave 8 replaces this with the full metadata layer.
 */
const SITE_NAME = "Austin & Jordyn's Wedding"
function getSiteUrl() {
  return (import.meta.env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')
}

function upsertMeta(name: string, content: string, property = false): void {
  const selector = property ? `meta[property="${name}"]` : `meta[name="${name}"]`
  let meta = document.querySelector<HTMLMetaElement>(selector)
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute(property ? 'property' : 'name', name)
    document.head.appendChild(meta)
  }
  meta.content = content
}

export interface PageMeta {
  title: string
  description: string
  canonical?: string
  image?: string
  noIndex?: boolean
}

export function useSocialImage(image = DEFAULT_SOCIAL_IMAGE): void {
  const siteUrl = getSiteUrl()
  const imageUrl = image.startsWith('http') ? image : `${siteUrl}${image}`
  useEffect(() => {
    upsertMeta('og:image', imageUrl, true)
    const size = getSocialImageDimensions(imageUrl, siteUrl)
    if (size) {
      upsertMeta('og:image:width', String(size.width), true)
      upsertMeta('og:image:height', String(size.height), true)
    } else {
      document.head.querySelector('meta[property="og:image:width"]')?.remove()
      document.head.querySelector('meta[property="og:image:height"]')?.remove()
    }
    document.head.querySelector('meta[name="twitter:image"]')?.remove()
    upsertMeta('twitter:image', imageUrl, true)
  }, [imageUrl, siteUrl])
}

export function usePageMeta({
  title,
  description,
  canonical,
  image = DEFAULT_SOCIAL_IMAGE,
  noIndex = false,
}: PageMeta): void {
  useSocialImage(image)
  const baseUrl = getSiteUrl()
  const fullTitle = `${title} | ${SITE_NAME}`
  const fullCanonical = canonical
    ? canonical.startsWith('http')
      ? canonical
      : `${baseUrl}${canonical}`
    : undefined

  useEffect(() => {
    document.title = fullTitle
    upsertMeta('description', description)
    upsertMeta('robots', noIndex ? 'noindex, nofollow' : 'index, follow')
    upsertMeta('og:title', fullTitle, true)
    upsertMeta('og:description', description, true)
    upsertMeta('og:type', 'website', true)
    upsertMeta('og:url', fullCanonical ?? window.location.href, true)
    upsertMeta('og:site_name', SITE_NAME, true)
    upsertMeta('og:locale', 'en_US', true)
    upsertMeta('twitter:card', 'summary_large_image')
    upsertMeta('twitter:title', fullTitle)
    upsertMeta('twitter:description', description)

    if (fullCanonical) {
      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
      if (!canonicalLink) {
        canonicalLink = document.createElement('link')
        canonicalLink.rel = 'canonical'
        document.head.appendChild(canonicalLink)
      }
      canonicalLink.href = fullCanonical
    } else {
      // The frozen SEOHead removes the canonical tag when a route passes none
      // (e.g. guest-share), so the static index.html canonical must not leak
      // into those routes.
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.remove()
    }
  }, [description, fullCanonical, fullTitle, noIndex])
}
