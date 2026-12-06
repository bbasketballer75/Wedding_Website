/**
 * Media manifest types, constants and runtime validation.
 *
 * Deliberately JSON-free: this module is imported by Node scripts
 * (`scripts/media-optimize.mjs` imports the `.ts` file directly, which Node
 * type-strips) and by the browser components. The generated manifest JSON is
 * only imported by `responsive-image.ts`, which scripts never load, so Node's
 * "JSON imports need attributes" rule never applies to the script graph.
 */

export type ImageFormat = 'avif' | 'webp' | 'jpg'

export const IMAGE_FORMATS: readonly ImageFormat[] = ['avif', 'webp', 'jpg']

export const IMAGE_MIME_TYPES: Record<ImageFormat, string> = {
  avif: 'image/avif',
  webp: 'image/webp',
  jpg: 'image/jpeg',
}

/**
 * Derivative widths, derived from the frozen breakpoints:
 * - `contracts/ui.json` breakpoints: mobile 768, tablet 1024, desktop 1280, wide 1536;
 * - frozen `src/components/ui/OptimizedImage.tsx` ResponsiveImage defaults:
 *   640×480, 768×576, 1024×768, 1280×960;
 * - frozen Home hero poster `w-[min(92vw,72rem)]` (≤1152 CSS px);
 * - frozen engagement cards `min-w-[220px] h-[280px]` (DPR-2 → 440/560);
 * - frozen gallery grid 2 (<768) / 3 (≥768) / 4 (≥1024) columns.
 */
export const DEFAULT_MEDIA_WIDTHS: readonly number[] = [320, 480, 640, 768, 1024, 1280, 1600, 1920]

/** Default quality per format (documented in `rebuild/perf/media.config.json`). */
export const DEFAULT_MEDIA_QUALITY: Record<ImageFormat, number> = {
  avif: 55,
  webp: 80,
  jpg: 82,
}

export interface MediaDerivative {
  path: string
  bytes: number
  sha256: string
}

export interface MediaManifestEntry {
  /** Original public path, e.g. `/images/home/intro-video-poster.png`. */
  source: string
  width: number
  height: number
  aspectRatio: number
  dominantColor: string
  sourceSha256: string
  configHash: string
  /** `derivatives[width][format]` */
  derivatives: Record<string, Partial<Record<ImageFormat, MediaDerivative>>>
}

export interface MediaManifestConfig {
  widths: number[]
  formats: ImageFormat[]
  quality: Record<ImageFormat, number>
  generator: string
}

export interface MediaManifest {
  schemaVersion: number
  config: MediaManifestConfig
  images: Record<string, MediaManifestEntry>
}

export const EMPTY_MEDIA_MANIFEST: MediaManifest = {
  schemaVersion: 1,
  config: {
    widths: [],
    formats: ['avif', 'webp', 'jpg'],
    quality: { ...DEFAULT_MEDIA_QUALITY },
    generator: 'scripts/media-optimize.mjs',
  },
  images: {},
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`media manifest: ${label} must be a finite number`)
  }
  return value
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`media manifest: ${label} must be a string`)
  }
  return value
}

function parseDerivative(value: unknown, label: string): MediaDerivative {
  if (!isPlainObject(value)) throw new TypeError(`media manifest: ${label} must be an object`)
  return {
    path: assertString(value.path, `${label}.path`),
    bytes: assertNumber(value.bytes, `${label}.bytes`),
    sha256: assertString(value.sha256, `${label}.sha256`),
  }
}

/** Runtime validation for the generated manifest (used by scripts and components). */
export function parseMediaManifest(input: unknown): MediaManifest {
  if (!isPlainObject(input)) throw new TypeError('media manifest: root must be an object')
  const schemaVersion = assertNumber(input.schemaVersion, 'schemaVersion')
  if (schemaVersion !== 1) {
    throw new TypeError(`media manifest: unsupported schemaVersion ${schemaVersion}`)
  }

  if (!isPlainObject(input.config)) throw new TypeError('media manifest: config must be an object')
  const config = input.config
  const widths = config.widths
  if (!Array.isArray(widths)) throw new TypeError('media manifest: config.widths must be an array')
  if (!Array.isArray(config.formats)) {
    throw new TypeError('media manifest: config.formats must be an array')
  }
  if (!isPlainObject(config.quality)) {
    throw new TypeError('media manifest: config.quality must be an object')
  }

  const parsedImages: Record<string, MediaManifestEntry> = {}
  const images = input.images
  if (!isPlainObject(images)) throw new TypeError('media manifest: images must be an object')

  for (const [key, rawEntry] of Object.entries(images)) {
    if (!isPlainObject(rawEntry)) {
      throw new TypeError(`media manifest: images["${key}"] must be an object`)
    }
    if (!isPlainObject(rawEntry.derivatives)) {
      throw new TypeError(`media manifest: images["${key}"].derivatives must be an object`)
    }

    const derivatives: Record<string, Partial<Record<ImageFormat, MediaDerivative>>> = {}
    for (const [width, formats] of Object.entries(rawEntry.derivatives)) {
      if (!isPlainObject(formats)) {
        throw new TypeError(`media manifest: images["${key}"].derivatives["${width}"] invalid`)
      }
      const parsedFormats: Partial<Record<ImageFormat, MediaDerivative>> = {}
      for (const format of IMAGE_FORMATS) {
        const derivative = formats[format]
        if (derivative !== undefined) {
          parsedFormats[format] = parseDerivative(
            derivative,
            `images["${key}"].derivatives["${width}"].${format}`
          )
        }
      }
      derivatives[width] = parsedFormats
    }

    parsedImages[key] = {
      source: assertString(rawEntry.source, `images["${key}"].source`),
      width: assertNumber(rawEntry.width, `images["${key}"].width`),
      height: assertNumber(rawEntry.height, `images["${key}"].height`),
      aspectRatio: assertNumber(rawEntry.aspectRatio, `images["${key}"].aspectRatio`),
      dominantColor: assertString(rawEntry.dominantColor, `images["${key}"].dominantColor`),
      sourceSha256: assertString(rawEntry.sourceSha256, `images["${key}"].sourceSha256`),
      configHash: assertString(rawEntry.configHash, `images["${key}"].configHash`),
      derivatives,
    }
  }

  return {
    schemaVersion,
    config: {
      widths: widths.map((width, index) => assertNumber(width, `config.widths[${index}]`)),
      formats: config.formats as ImageFormat[],
      quality: config.quality as Record<ImageFormat, number>,
      generator: assertString(config.generator, 'config.generator'),
    },
    images: parsedImages,
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime manifest (bundle-facing, verification fields stripped)            */
/* ------------------------------------------------------------------------- */

/**
 * The browser only needs a derivative's public path. `bytes`, `sha256`,
 * `sourceSha256` and `configHash` exist so `--check` can prove the derivative
 * set has not drifted, and nothing at runtime reads them.
 *
 * Carrying them into the bundle was measurable: the full manifest is ~119 KB,
 * and because `Avatar` -> `ResponsivePicture` -> `responsive-image` imports it,
 * it landed in an 89.8 KB `Avatar` chunk that loads on the guestbook and the
 * lightbox too. This is defect D4 from `docs/rebuild/MEDIA_OPTIMIZATION.md`.
 */
export interface RuntimeDerivative {
  path: string
}

export interface RuntimeManifestEntry {
  source: string
  width: number
  height: number
  aspectRatio: number
  dominantColor: string
  derivatives: Record<string, Partial<Record<ImageFormat, RuntimeDerivative>>>
}

export interface RuntimeMediaManifest {
  schemaVersion: number
  images: Record<string, RuntimeManifestEntry>
}

export const EMPTY_RUNTIME_MANIFEST: RuntimeMediaManifest = {
  schemaVersion: 1,
  images: {},
}

/** Drop every verification-only field from a full manifest. */
export function toRuntimeManifest(manifest: MediaManifest): RuntimeMediaManifest {
  const images: Record<string, RuntimeManifestEntry> = {}
  for (const [key, entry] of Object.entries(manifest.images)) {
    const derivatives: RuntimeManifestEntry['derivatives'] = {}
    for (const [width, formats] of Object.entries(entry.derivatives)) {
      const stripped: Partial<Record<ImageFormat, RuntimeDerivative>> = {}
      for (const format of IMAGE_FORMATS) {
        const derivative = formats[format]
        if (derivative) stripped[format] = { path: derivative.path }
      }
      derivatives[width] = stripped
    }
    images[key] = {
      source: entry.source,
      width: entry.width,
      height: entry.height,
      aspectRatio: entry.aspectRatio,
      dominantColor: entry.dominantColor,
      derivatives,
    }
  }
  return { schemaVersion: manifest.schemaVersion, images }
}

/** Deterministic JSON: sorted image keys, numeric width order, format order. */
export function serializeRuntimeManifest(manifest: RuntimeMediaManifest): string {
  const images: Record<string, RuntimeManifestEntry> = {}
  for (const source of Object.keys(manifest.images).sort()) {
    const entry = manifest.images[source]
    if (!entry) continue
    const derivatives: RuntimeManifestEntry['derivatives'] = {}
    const widths = Object.keys(entry.derivatives)
      .map(Number)
      .sort((a, b) => a - b)
    for (const width of widths) {
      const formats = entry.derivatives[String(width)]
      if (!formats) continue
      const ordered: Partial<Record<ImageFormat, RuntimeDerivative>> = {}
      for (const format of IMAGE_FORMATS) {
        const derivative = formats[format]
        if (derivative) ordered[format] = derivative
      }
      derivatives[String(width)] = ordered
    }
    images[source] = { ...entry, derivatives }
  }
  return `${JSON.stringify({ schemaVersion: manifest.schemaVersion, images }, null, 2)}\n`
}

/** Validate the generated runtime manifest (scripts and components). */
export function parseRuntimeManifest(input: unknown): RuntimeMediaManifest {
  if (!isPlainObject(input)) throw new TypeError('runtime manifest: root must be an object')
  const schemaVersion = assertNumber(input.schemaVersion, 'schemaVersion')
  if (schemaVersion !== 1) {
    throw new TypeError(`runtime manifest: unsupported schemaVersion ${schemaVersion}`)
  }
  if (!isPlainObject(input.images)) {
    throw new TypeError('runtime manifest: images must be an object')
  }

  const parsedImages: Record<string, RuntimeManifestEntry> = {}
  for (const [key, rawEntry] of Object.entries(input.images)) {
    if (!isPlainObject(rawEntry)) {
      throw new TypeError(`runtime manifest: images["${key}"] must be an object`)
    }
    if (!isPlainObject(rawEntry.derivatives)) {
      throw new TypeError(`runtime manifest: images["${key}"].derivatives must be an object`)
    }
    const derivatives: Record<string, Partial<Record<ImageFormat, RuntimeDerivative>>> = {}
    for (const [width, formats] of Object.entries(rawEntry.derivatives)) {
      if (!isPlainObject(formats)) {
        throw new TypeError(
          `runtime manifest: images["${key}"].derivatives["${width}"] invalid`
        )
      }
      const parsedFormats: Partial<Record<ImageFormat, RuntimeDerivative>> = {}
      for (const format of IMAGE_FORMATS) {
        const derivative = formats[format]
        if (derivative === undefined) continue
        if (!isPlainObject(derivative)) {
          throw new TypeError(
            `runtime manifest: images["${key}"].derivatives["${width}"].${format} invalid`
          )
        }
        parsedFormats[format] = {
          path: assertString(derivative.path, `images["${key}"].${width}.${format}.path`),
        }
      }
      derivatives[width] = parsedFormats
    }

    parsedImages[key] = {
      source: assertString(rawEntry.source, `images["${key}"].source`),
      width: assertNumber(rawEntry.width, `images["${key}"].width`),
      height: assertNumber(rawEntry.height, `images["${key}"].height`),
      aspectRatio: assertNumber(rawEntry.aspectRatio, `images["${key}"].aspectRatio`),
      dominantColor: assertString(rawEntry.dominantColor, `images["${key}"].dominantColor`),
      derivatives,
    }
  }

  return { schemaVersion, images: parsedImages }
}
