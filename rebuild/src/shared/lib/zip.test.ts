import { describe, expect, it } from 'vitest'
import { crc32, createZipArchive, MAX_ZIP_ENTRIES } from './zip'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

interface ReadEntry {
  name: string
  data: Uint8Array
  crc: number
  method: number
}

/**
 * Independent PKZIP reader written against the format spec (not against the
 * writer), so a bug in the writer cannot hide behind a matching reader.
 */
function readZip(bytes: Uint8Array): ReadEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = bytes.length - 22
  expect(view.getUint32(eocd, true)).toBe(0x06054b50)
  const count = view.getUint16(eocd + 10, true)
  const centralOffset = view.getUint32(eocd + 16, true)
  const centralSize = view.getUint32(eocd + 12, true)
  expect(centralOffset + centralSize).toBe(eocd)

  const entries: ReadEntry[] = []
  let cursor = centralOffset
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50)
    const method = view.getUint16(cursor + 10, true)
    const crc = view.getUint32(cursor + 16, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))

    expect(view.getUint32(localOffset, true)).toBe(0x04034b50)
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const data = bytes.subarray(dataStart, dataStart + compressedSize)

    expect(compressedSize).toBe(uncompressedSize)
    entries.push({ name, data, crc, method })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  expect(cursor).toBe(eocd)
  return entries
}

describe('crc32', () => {
  it('matches the IEEE 802.3 check value', () => {
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926)
  })

  it('returns 0 for empty input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0)
  })
})

describe('createZipArchive', () => {
  it('writes a readable archive that round-trips every entry', () => {
    const input = [
      { name: '01-first.txt', data: encoder.encode('hello world') },
      { name: 'nested/02-second.bin', data: new Uint8Array([0, 1, 2, 253, 254, 255]) },
      { name: '03-empty.txt', data: new Uint8Array(0) },
    ]
    const entries = readZip(createZipArchive(input))

    expect(entries).toHaveLength(3)
    expect(entries.map(entry => entry.name)).toEqual([
      '01-first.txt',
      'nested/02-second.bin',
      '03-empty.txt',
    ])
    expect(decoder.decode(entries[0]!.data)).toBe('hello world')
    expect(Array.from(entries[1]!.data)).toEqual([0, 1, 2, 253, 254, 255])
    expect(entries[2]!.data).toHaveLength(0)
  })

  it('stores entries uncompressed and records a correct CRC', () => {
    const data = encoder.encode('the poradas')
    const [entry] = readZip(createZipArchive([{ name: 'a.txt', data }]))
    expect(entry!.method).toBe(0)
    expect(entry!.crc).toBe(crc32(data))
  })

  it('produces byte-identical output for identical input', () => {
    const entries = [{ name: 'a.txt', data: encoder.encode('deterministic') }]
    expect(Array.from(createZipArchive(entries))).toEqual(Array.from(createZipArchive(entries)))
  })

  it('writes an empty but valid archive for no entries', () => {
    const archive = createZipArchive([])
    expect(archive).toHaveLength(22)
    expect(readZip(archive)).toEqual([])
  })

  it('preserves UTF-8 names', () => {
    const entries = readZip(
      createZipArchive([{ name: 'caf\u00e9-\u2764.txt', data: encoder.encode('x') }])
    )
    expect(entries[0]!.name).toBe('caf\u00e9-\u2764.txt')
  })

  it.each([
    ['an empty name', ''],
    ['an absolute path', '/etc/passwd'],
    ['a Windows drive path', 'C:/temp/a.txt'],
    ['a traversal segment', '../escape.txt'],
    ['a nested traversal segment', 'a/../../escape.txt'],
    ['a backslash', 'a\\b.txt'],
  ])('rejects %s', (_label, name) => {
    expect(() => createZipArchive([{ name, data: encoder.encode('x') }])).toThrow()
  })

  it('exposes the ZIP64-free entry ceiling', () => {
    expect(MAX_ZIP_ENTRIES).toBe(0xffff)
  })
})
