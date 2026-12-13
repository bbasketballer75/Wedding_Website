/**
 * Zero-dependency, store-only ZIP writer.
 *
 * The archive only ever packs already-compressed photographs (JPEG/WebP/AVIF),
 * so DEFLATE would save a fraction of a percent while adding a runtime
 * dependency the QUALITY_BAR dependency policy would have to approve. A
 * store-only writer keeps the download path dependency-free and fully testable.
 *
 * Output is a standard PKZIP archive: local file headers + central directory +
 * end-of-central-directory record, UTF-8 names (general purpose bit 11).
 */

/** One file in the archive. `data` is stored verbatim (method 0). */
export interface ZipEntry {
  name: string
  data: Uint8Array
  /** Modification timestamp; defaults to a fixed epoch so output is deterministic. */
  date?: Date
}

const LOCAL_HEADER_SIGNATURE = 0x04034b50
const CENTRAL_HEADER_SIGNATURE = 0x02014b50
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50
const VERSION_NEEDED = 20
const VERSION_MADE_BY = 20
/** General purpose bit 11: file name is UTF-8. */
const UTF8_NAME_FLAG = 0x0800
const STORED_METHOD = 0
const FIXED_DOS_DATE = new Date(Date.UTC(2025, 0, 1, 0, 0, 0))

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

/** CRC-32 (IEEE 802.3), the checksum ZIP requires for every entry. */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Convert a JS date into the MS-DOS time/date pair ZIP headers store. */
function toDosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getUTCFullYear())
  const time =
    (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1)
  const dosDate = ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate()
  return { time, date: dosDate }
}

/** Reject names that would escape the archive or break Windows extraction. */
function assertSafeName(name: string): void {
  if (name.length === 0) throw new Error('ZIP entry name must not be empty')
  if (name.includes('\\')) throw new Error(`ZIP entry name must not contain a backslash: ${name}`)
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) {
    throw new Error(`ZIP entry name must be relative: ${name}`)
  }
  if (name.split('/').some(segment => segment === '..')) {
    throw new Error(`ZIP entry name must not traverse directories: ${name}`)
  }
}

/**
 * Build a ZIP archive from `entries`.
 *
 * Deterministic for a given input: entries are written in the order supplied
 * and timestamps default to a fixed epoch unless the caller passes one.
 */
export function createZipArchive(entries: readonly ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const prepared = entries.map(entry => {
    assertSafeName(entry.name)
    const nameBytes = encoder.encode(entry.name)
    const { time, date } = toDosDateTime(entry.date ?? FIXED_DOS_DATE)
    return {
      nameBytes,
      data: entry.data,
      crc: crc32(entry.data),
      time,
      date,
    }
  })

  const localSize = prepared.reduce(
    (total, entry) => total + 30 + entry.nameBytes.length + entry.data.length,
    0
  )
  const centralSize = prepared.reduce((total, entry) => total + 46 + entry.nameBytes.length, 0)
  const output = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(output.buffer)

  let offset = 0
  const localOffsets: number[] = []

  for (const entry of prepared) {
    localOffsets.push(offset)
    view.setUint32(offset, LOCAL_HEADER_SIGNATURE, true)
    view.setUint16(offset + 4, VERSION_NEEDED, true)
    view.setUint16(offset + 6, UTF8_NAME_FLAG, true)
    view.setUint16(offset + 8, STORED_METHOD, true)
    view.setUint16(offset + 10, entry.time, true)
    view.setUint16(offset + 12, entry.date, true)
    view.setUint32(offset + 14, entry.crc, true)
    view.setUint32(offset + 18, entry.data.length, true)
    view.setUint32(offset + 22, entry.data.length, true)
    view.setUint16(offset + 26, entry.nameBytes.length, true)
    view.setUint16(offset + 28, 0, true)
    output.set(entry.nameBytes, offset + 30)
    offset += 30 + entry.nameBytes.length
    output.set(entry.data, offset)
    offset += entry.data.length
  }

  const centralDirectoryOffset = offset

  prepared.forEach((entry, index) => {
    view.setUint32(offset, CENTRAL_HEADER_SIGNATURE, true)
    view.setUint16(offset + 4, VERSION_MADE_BY, true)
    view.setUint16(offset + 6, VERSION_NEEDED, true)
    view.setUint16(offset + 8, UTF8_NAME_FLAG, true)
    view.setUint16(offset + 10, STORED_METHOD, true)
    view.setUint16(offset + 12, entry.time, true)
    view.setUint16(offset + 14, entry.date, true)
    view.setUint32(offset + 16, entry.crc, true)
    view.setUint32(offset + 20, entry.data.length, true)
    view.setUint32(offset + 24, entry.data.length, true)
    view.setUint16(offset + 28, entry.nameBytes.length, true)
    view.setUint16(offset + 30, 0, true)
    view.setUint16(offset + 32, 0, true)
    view.setUint16(offset + 34, 0, true)
    view.setUint16(offset + 36, 0, true)
    view.setUint32(offset + 38, 0, true)
    view.setUint32(offset + 42, localOffsets[index] ?? 0, true)
    output.set(entry.nameBytes, offset + 46)
    offset += 46 + entry.nameBytes.length
  })

  view.setUint32(offset, END_OF_CENTRAL_DIRECTORY_SIGNATURE, true)
  view.setUint16(offset + 4, 0, true)
  view.setUint16(offset + 6, 0, true)
  view.setUint16(offset + 8, prepared.length, true)
  view.setUint16(offset + 10, prepared.length, true)
  view.setUint32(offset + 12, centralSize, true)
  view.setUint32(offset + 16, centralDirectoryOffset, true)
  view.setUint16(offset + 20, 0, true)

  return output
}

/** Maximum entries the ZIP64-free format can address. */
export const MAX_ZIP_ENTRIES = 0xffff
