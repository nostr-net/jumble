// @vitest-environment jsdom

import type { TProfile } from '@/types'
import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchProfile: vi.fn() }))
vi.mock('@/services/client.service', () => ({
  default: Object.assign(new EventTarget(), { fetchProfile: mocks.fetchProfile })
}))

import store from './profile-store.service'

let nextKey = 0
let pubkey: string
const profile = (username: string, created_at?: number): TProfile => ({
  pubkey,
  npub: '',
  username,
  created_at
})
const flush = () => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => {
  pubkey = (++nextKey).toString(16).padStart(64, '0')
  mocks.fetchProfile.mockReset()
})

it('does not replace an event-backed profile with an account placeholder', () => {
  store.setProfile(profile('real', 10))
  store.setProfile(profile('placeholder'))
  expect(store.getSnapshot(pubkey)?.profile?.username).toBe('real')
})

it('keeps a pending lookup alive when a placeholder arrives', async () => {
  mocks.fetchProfile.mockResolvedValue(profile('real', 10))
  store.load(pubkey)
  store.setProfile(profile('placeholder'))
  expect(store.getSnapshot(pubkey)).toMatchObject({ fetching: true })
  await flush()
  expect(store.getSnapshot(pubkey)).toMatchObject({
    profile: { username: 'real' },
    fetching: false
  })
})

it.each([
  [20, 'lookup'],
  [5, 'external']
])('settles with the freshest profile (lookup at %s)', async (createdAt, expected) => {
  mocks.fetchProfile.mockResolvedValue(profile('lookup', createdAt))
  store.load(pubkey)
  store.setProfile(profile('external', 10))
  await flush()
  expect(store.getSnapshot(pubkey)).toMatchObject({
    profile: { username: expected },
    fetching: false
  })
})

it('announces the loading state when a lookup is retried', async () => {
  mocks.fetchProfile.mockRejectedValueOnce(new Error('miss'))
  store.load(pubkey)
  await flush()
  expect(store.getSnapshot(pubkey)?.error).toBeTruthy()

  const { nip19 } = await import('nostr-tools')
  mocks.fetchProfile.mockResolvedValue(profile('found', 1))
  const seen: unknown[] = []
  const unsubscribe = store.subscribe(pubkey, () => seen.push(store.getSnapshot(pubkey)))
  store.load(nip19.nprofileEncode({ pubkey, relays: ['wss://hint.example'] }))
  expect(seen).toEqual([expect.objectContaining({ fetching: true, error: null })])
  await flush()
  unsubscribe()
})
