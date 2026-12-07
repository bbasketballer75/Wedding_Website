export const DEFAULT_SITE_URL = 'https://www.theporadas.com'
export const DEFAULT_SOCIAL_IMAGE = '/images/home/intro-video-poster.png'

const socialImages = [
  { path: DEFAULT_SOCIAL_IMAGE, width: 1920, height: 1080 },
  { path: '/images/film/main-film-poster.png', width: 1920, height: 1080 },
  { path: '/images/og-image.webp', width: 1200, height: 630 },
]

/** Only declare dimensions for an exact asset served by this site. */
export function getSocialImageDimensions(imageUrl: string, siteUrl: string) {
  return socialImages.find(
    ({ path }) =>
      imageUrl === path || imageUrl === siteUrl + path || imageUrl === DEFAULT_SITE_URL + path
  )
}
