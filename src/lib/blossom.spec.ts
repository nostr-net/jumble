import type { TDraftEvent } from '@/types'
import { finalizeEvent, generateSecretKey } from 'nostr-tools'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createUploadAuth,
  encodeAuthorizationHeader,
  getBlobSha256,
  getHashFromURL,
  mirrorBlob
} from './blossom'

const HASH_OF_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
const secretKey = generateSecretKey()
const signEvent = async (draft: TDraftEvent) => finalizeEvent(draft, secretKey)

afterEach(() => vi.unstubAllGlobals())

describe('blossom helpers', () => {
  it('hashes with and without Web Crypto', async () => {
    expect(await getBlobSha256(new Blob(['abc']))).toBe(HASH_OF_ABC)
    vi.stubGlobal('crypto', {})
    expect(await getBlobSha256(new Blob(['abc']))).toBe(HASH_OF_ABC)
  })

  it('takes the last hash in a URL path', () => {
    const other = 'a'.repeat(64)
    expect(getHashFromURL(new URL(`https://x.example/${other}/${HASH_OF_ABC}.png`))).toBe(
      HASH_OF_ABC
    )
    expect(getHashFromURL(new URL(`https://x.example/a.png?h=${other}`))).toBeNull()
  })

  it('authorizes each distinct blob once, in order, for a limited time', async () => {
    const files = [new Blob(['abc']), new Blob(['abc']), new Blob(['b'])]
    const auth = await createUploadAuth(signEvent, files, 'Uploading')
    expect(auth.kind).toBe(24242)
    expect(auth.tags).toEqual([
      ['t', 'upload'],
      ['expiration', String(auth.created_at + 3600)],
      ['x', HASH_OF_ABC],
      ['x', await getBlobSha256(files[2])]
    ])
  })

  it('sends a mirror request with a decodable header and reports a refusal', async () => {
    const auth = await createUploadAuth(signEvent, [new Blob(['abc'])], '上传 🫿')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 403, headers: { 'x-reason': 'No' } }))
    vi.stubGlobal('fetch', fetchMock)
    const blob = { url: 'https://a.example/f', sha256: HASH_OF_ABC, size: 3 }

    await mirrorBlob('https://b.example/', blob, auth)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://b.example/mirror')
    expect(init.body).toBe(JSON.stringify({ url: blob.url }))
    const token = encodeAuthorizationHeader(auth).slice('Nostr '.length)
    expect(init.headers.Authorization).toBe(`Nostr ${token}`)
    expect(token).not.toMatch(/[+/=]/)
    expect(JSON.parse(Buffer.from(token, 'base64url').toString()).content).toBe('上传 🫿')

    await expect(mirrorBlob('https://b.example/', blob, auth)).rejects.toThrow('No')
  })
})
