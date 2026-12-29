// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FeedContent from './FeedContent'

const feed = vi.hoisted(() => ({
  feedInfo: null as { feedType: string; id?: string } | null
}))

vi.mock('@/providers/FeedProvider', () => ({ useFeed: () => feed }))
vi.mock('./FilterFeed', () => ({ default: () => createElement('div', null, 'filter-feed') }))
vi.mock('./RelaysFeed', () => ({ default: () => createElement('div', null, 'relays-feed') }))
vi.mock('./PinnedFeed', () => ({ default: () => createElement('div', null, 'pinned-feed') }))
vi.mock('@/components/FollowingFeed', () => ({
  default: () => createElement('div', null, 'following-feed')
}))
vi.mock('@/components/RelayInfo', () => ({
  default: () => createElement('div', null, 'relay-info')
}))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it.each(['hashtag', 'people', 'list', 'filter'] as const)(
  'opens a %s column with the unified filter feed',
  async (feedType) => {
    feed.feedInfo = { feedType }
    await act(async () => root.render(createElement(FeedContent)))
    expect(container.textContent).toBe('filter-feed')
  }
)

it('keeps a single relay column on the relay feed', async () => {
  feed.feedInfo = { feedType: 'relay', id: 'wss://relay.example/' }
  await act(async () => root.render(createElement(FeedContent, { showRelayDetails: true })))
  expect(container.textContent).toContain('relay-info')
  expect(container.textContent).toContain('relays-feed')
})
