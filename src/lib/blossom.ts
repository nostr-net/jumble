import type { TDraftEvent } from '@/types'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import type { VerifiedEvent } from 'nostr-tools'

const BLOSSOM_AUTH_KIND = 24242
const AUTH_LIFETIME_SECONDS = 60 * 60

export type TBlobDescriptor = {
  url: string
  sha256: string
  size: number
  type?: string
  /** Tags describing the file, as the server chose to send them. */
  nip94?: unknown
}

const blobHashes = new WeakMap<Blob, Promise<string>>()

/** Hex SHA-256 of a blob. Remembered per blob, since one upload needs it several times. */
export function getBlobSha256(blob: Blob): Promise<string> {
  let hash = blobHashes.get(blob)
  if (!hash) {
    hash = computeSha256(blob)
    blobHashes.set(blob, hash)
  }
  return hash
}

async function computeSha256(blob: Blob) {
  const buffer = await blob.arrayBuffer()
  // Web Crypto only exists on secure origins, which excludes http:// on a LAN.
  const bytes = globalThis.crypto?.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
    : sha256(new Uint8Array(buffer))
  return bytesToHex(bytes)
}

/** The last SHA-256 in a URL's path, which is how Blossom servers name files. */
export function getHashFromURL(url: URL): string | null {
  return url.pathname.match(/[0-9a-f]{64}/gi)?.at(-1) ?? null
}

/** Signs one BUD-11 event that authorizes uploading all of the given blobs. */
export async function createUploadAuth(
  signEvent: (draft: TDraftEvent) => Promise<VerifiedEvent>,
  blobs: Blob[],
  message: string
): Promise<VerifiedEvent> {
  const now = Math.floor(Date.now() / 1000)
  const hashes = new Set(await Promise.all(blobs.map(getBlobSha256)))
  return signEvent({
    kind: BLOSSOM_AUTH_KIND,
    created_at: now,
    content: message,
    tags: [
      ['t', 'upload'],
      ['expiration', String(now + AUTH_LIFETIME_SECONDS)],
      ...Array.from(hashes, (hash) => ['x', hash])
    ]
  })
}

/** Authorization header value: the signed event as unpadded Base64URL. */
export function encodeAuthorizationHeader(auth: VerifiedEvent): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(JSON.stringify(auth))) {
    binary += String.fromCharCode(byte)
  }
  const token = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `Nostr ${token}`
}

/** Asks a server to copy a blob from the server it was uploaded to (BUD-04). */
export async function mirrorBlob(server: string, blob: TBlobDescriptor, auth: VerifiedEvent) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-SHA-256': blob.sha256,
    'X-Content-Length': String(blob.size),
    Authorization: encodeAuthorizationHeader(auth)
  }
  if (blob.type) headers['X-Content-Type'] = blob.type
  const response = await fetch(new URL('/mirror', server), {
    method: 'PUT',
    headers,
    body: JSON.stringify({ url: blob.url })
  })
  if (!response.ok) {
    throw new Error(response.headers.get('x-reason') || `Mirroring failed (${response.status})`)
  }
}
