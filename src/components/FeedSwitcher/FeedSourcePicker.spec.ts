// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { nip19 } from 'nostr-tools'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FeedSourcePicker from './FeedSourcePicker'

const alice = 'a'.repeat(64)
const bob = 'b'.repeat(64)
const npub = nip19.npubEncode(alice)
const list = nip19.naddrEncode({ kind: 30000, pubkey: alice, identifier: 'friends' })

const feed = vi.hoisted(() => ({
  feedInfo: null as {
    feedType: string
    filter?: unknown
    hashtag?: string
    pubkeys?: string[]
  } | null,
  switchToFeed: vi.fn()
}))

vi.mock('@/providers/FeedProvider', () => ({ useFeed: () => feed }))
vi.mock('@/hooks', () => ({
  useSearchProfiles: () => ({ profiles: [], isFetching: false })
}))
vi.mock('@/services/client.service', () => ({
  default: { fetchPeopleList: vi.fn(async () => {}), getEventHints: () => [] }
}))
vi.mock('../RelayIcon', () => ({ default: () => null }))
vi.mock('../UserAvatar', () => ({ SimpleUserAvatar: () => null }))
vi.mock('../Username', () => ({
  SimpleUsername: ({ userId }: { userId: string }) =>
    createElement('span', null, userId.slice(0, 4))
}))
vi.mock('../UserItem', () => ({
  default: ({ userId }: { userId: string }) => createElement('span', null, userId),
  UserItemSkeleton: () => null
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  feed.feedInfo = null
  feed.switchToFeed.mockReset()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

async function renderPicker() {
  await act(async () => root.render(createElement(FeedSourcePicker)))
}

async function typeAndEnter(value: string) {
  const input = container.querySelector('input')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setValue.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
}

it('combines a hashtag, a person and a relay, then opens one filter feed', async () => {
  await renderPicker()
  await typeAndEnter('#Memes')
  await typeAndEnter(npub)
  await typeAndEnter('wss://relay.example')
  expect(container.textContent).toContain('#memes')
  expect(container.textContent).toContain(
    'Shows posts with any of the hashtags, by any of the people, on any of the relays.'
  )

  const show = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Show posts'
  )!
  await act(async () => show.click())
  expect(feed.switchToFeed).toHaveBeenCalledExactlyOnceWith({
    feedType: 'filter',
    filter: {
      hashtags: ['memes'],
      pubkeys: [alice],
      lists: [],
      relays: ['wss://relay.example/']
    }
  })
})

it('opens a single hashtag as a hashtag feed and can remove a chip', async () => {
  await renderPicker()
  await typeAndEnter('#gm')
  await typeAndEnter('#nostr')
  const remove = container.querySelector('[aria-label="Remove"]') as HTMLButtonElement
  await act(async () => remove.click())
  const show = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Show posts'
  )!
  await act(async () => show.click())
  expect(feed.switchToFeed).toHaveBeenCalledExactlyOnceWith({
    feedType: 'hashtag',
    hashtag: 'nostr'
  })
})

it('starts from the open feed so another person can be added', async () => {
  feed.feedInfo = { feedType: 'people', pubkeys: [alice] }
  await renderPicker()
  await typeAndEnter(nip19.npubEncode(bob))
  const show = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Show posts'
  )!
  await act(async () => show.click())
  expect(feed.switchToFeed).toHaveBeenCalledExactlyOnceWith({
    feedType: 'people',
    pubkeys: [alice, bob]
  })
})

it('keeps a list address as a list feed', async () => {
  await renderPicker()
  await typeAndEnter(list)
  const show = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Show posts'
  )!
  await act(async () => show.click())
  expect(feed.switchToFeed).toHaveBeenCalledExactlyOnceWith({ feedType: 'list', id: list })
})
