// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { kinds, nip19, type Event } from 'nostr-tools'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FilterFeed from './FilterFeed'

const alice = 'a'.repeat(64)
const bob = 'b'.repeat(64)
const carol = 'c'.repeat(64)
const listId = nip19.naddrEncode({ kind: 30000, pubkey: alice, identifier: 'friends' })
const followListId = nip19.naddrEncode({ kind: kinds.Contacts, pubkey: alice, identifier: '' })

const feed = vi.hoisted(() => ({
  feedInfo: null as {
    feedType: string
    hashtag?: string
    pubkeys?: string[]
    id?: string
    name?: string
    filter?: unknown
  } | null
}))
const renderNormalFeed = vi.hoisted(() => vi.fn((_props: Record<string, unknown>) => null))
const client = vi.hoisted(() => ({
  fetchPeopleList: vi.fn(),
  generateSubRequestsForPubkeys: vi.fn(),
  getEventHints: vi.fn(() => [])
}))

vi.mock('@/providers/FeedProvider', () => ({ useFeed: () => feed }))
vi.mock('@/providers/NostrProvider', () => ({ useNostr: () => ({ pubkey: bob }) }))
vi.mock('@/components/NormalFeed', () => ({ default: renderNormalFeed }))
vi.mock('@/components/LoadFailed', () => ({
  default: ({ onRetry }: { onRetry: () => void }) =>
    createElement('button', { onClick: onRetry }, 'retry')
}))
vi.mock('@/services/client.service', () => ({ default: client }))
vi.mock('@/lib/relay', () => ({ getDefaultRelayUrls: () => ['wss://default.example/'] }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  renderNormalFeed.mockClear()
  client.fetchPeopleList.mockReset()
  client.generateSubRequestsForPubkeys.mockReset()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

async function renderFeed(feedInfo: NonNullable<typeof feed.feedInfo>) {
  feed.feedInfo = feedInfo
  await act(async () => root.render(createElement(FilterFeed)))
}

function lastFeedProps() {
  return renderNormalFeed.mock.lastCall?.[0] as {
    feedId: string
    subRequests: { urls: string[]; filter: Record<string, unknown> }[]
    onlyFromRelays?: boolean
    isPubkeyFeed?: boolean
    disable24hMode?: boolean
    showRelayCloseReason?: boolean
  }
}

it('loads a hashtag feed from the default relays and turns off the 24h window', async () => {
  await renderFeed({ feedType: 'hashtag', hashtag: 'memes' })
  await vi.waitFor(() => expect(renderNormalFeed).toHaveBeenCalled())
  expect(lastFeedProps()).toMatchObject({
    feedId: 'hashtag',
    subRequests: [{ urls: ['wss://default.example/'], filter: { '#t': ['memes'] } }],
    onlyFromRelays: false,
    disable24hMode: true,
    isPubkeyFeed: false
  })
})

it('asks author relays for a people feed', async () => {
  client.generateSubRequestsForPubkeys.mockResolvedValue([
    { urls: ['wss://alice.example/'], filter: { authors: [alice] } }
  ])
  await renderFeed({ feedType: 'people', pubkeys: [alice] })
  await vi.waitFor(() => expect(renderNormalFeed).toHaveBeenCalled())
  expect(client.generateSubRequestsForPubkeys).toHaveBeenCalledExactlyOnceWith([alice], bob)
  expect(lastFeedProps()).toMatchObject({
    feedId: 'people',
    subRequests: [{ urls: ['wss://alice.example/'], filter: { authors: [alice] } }],
    isPubkeyFeed: true,
    onlyFromRelays: false
  })
})

it('combines hashtags, people and relays so every kind must match', async () => {
  await renderFeed({
    feedType: 'filter',
    filter: {
      hashtags: ['memes', 'cats'],
      pubkeys: [alice, bob],
      lists: [],
      relays: ['wss://one.example/', 'wss://two.example/']
    }
  })
  await vi.waitFor(() => expect(renderNormalFeed).toHaveBeenCalled())
  expect(client.generateSubRequestsForPubkeys).not.toHaveBeenCalled()
  expect(lastFeedProps()).toMatchObject({
    subRequests: [
      {
        urls: ['wss://one.example/', 'wss://two.example/'],
        filter: { '#t': ['memes', 'cats'], authors: [alice, bob] }
      }
    ],
    onlyFromRelays: true,
    isPubkeyFeed: true,
    disable24hMode: true,
    showRelayCloseReason: true
  })
})

it('expands list members, including a follow-list owner, before loading posts', async () => {
  const listEvent = (id: string, kind: number, pubkey: string, members: string[]): Event => ({
    id,
    pubkey,
    kind,
    created_at: 1,
    tags: [['d', kind === 30000 ? 'friends' : ''], ...members.map((member) => ['p', member])],
    content: '',
    sig: ''
  })
  client.fetchPeopleList.mockImplementation(
    async (address: { identifier: string }, cb: (event: Event) => void) => {
      if (address.identifier === 'friends') cb(listEvent('1'.repeat(64), 30000, alice, [bob]))
      else cb(listEvent('2'.repeat(64), kinds.Contacts, alice, [carol]))
    }
  )
  client.generateSubRequestsForPubkeys.mockImplementation(async (authors: string[]) => [
    { urls: ['wss://people.example/'], filter: { authors } }
  ])

  await renderFeed({
    feedType: 'filter',
    filter: {
      hashtags: [],
      pubkeys: [],
      lists: [{ id: listId }, { id: followListId }],
      relays: []
    }
  })
  await vi.waitFor(() => expect(renderNormalFeed).toHaveBeenCalled())
  const authors = (client.generateSubRequestsForPubkeys.mock.calls[0][0] as string[]).slice().sort()
  expect(authors).toEqual([alice, bob, carol].sort())
})

it("shows an empty-list message instead of everybody's posts", async () => {
  client.fetchPeopleList.mockImplementation(
    async (_address: unknown, cb: (event: Event) => void) => {
      cb({
        id: '1'.repeat(64),
        pubkey: alice,
        kind: 30000,
        created_at: 1,
        tags: [['d', 'friends']],
        content: '',
        sig: ''
      })
    }
  )
  await renderFeed({ feedType: 'list', id: listId, name: 'Friends' })
  await vi.waitFor(() => expect(container.textContent).toContain('This list has no public members'))
  expect(renderNormalFeed).not.toHaveBeenCalled()
})

it('shows a retry when author relays cannot be found', async () => {
  client.generateSubRequestsForPubkeys.mockRejectedValueOnce(new Error('offline'))
  await renderFeed({ feedType: 'people', pubkeys: [alice] })
  await vi.waitFor(() => expect(container.textContent).toContain('retry'))
  client.generateSubRequestsForPubkeys.mockResolvedValueOnce([
    { urls: ['wss://alice.example/'], filter: { authors: [alice] } }
  ])
  await act(async () => container.querySelector('button')!.click())
  await vi.waitFor(() => expect(renderNormalFeed).toHaveBeenCalled())
})
