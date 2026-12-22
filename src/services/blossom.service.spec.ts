import { expect, it, vi } from 'vitest'

vi.mock('@/services/client.service', () => ({
  default: { fetchBlossomServerList: async () => ['https://mirror.example/'] }
}))
vi.mock('@/services/blossom-cache.service', () => ({
  default: { rewriteUrl: () => null, hostname: null }
}))

import blossom from './blossom.service'

it('still falls back to mirrors when only a thumbnail of the original loaded', async () => {
  const hash = 'a'.repeat(64)
  const url = `https://image.nostr.build/${hash}.png`
  await blossom.getValidUrl(url, 'pubkey')
  blossom.markVariantAsSuccess(url, url)
  expect(blossom.peekValidUrl(url, 'pubkey')).toBe(url)
  await expect(blossom.tryNextUrl(url)).resolves.toBe(`https://mirror.example/${hash}.png`)
})

it('reuses the mirror whose thumbnail loaded', async () => {
  const url = `https://image.nostr.build/${'b'.repeat(64)}.png`
  const mirror = `https://mirror.example/${'b'.repeat(64)}.png`
  await blossom.getValidUrl(url, 'pubkey')
  blossom.markVariantAsSuccess(url, mirror)
  await expect(blossom.getValidUrl(url, 'pubkey')).resolves.toBe(mirror)
})
