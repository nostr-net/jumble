import { nip19 } from 'nostr-tools'
import { describe, expect, it } from 'vitest'
import {
  getFeedFilter,
  getFeedInfoFromFilter,
  getFollowListAddress,
  normalizeFeedFilter,
  parseFeedSource,
  parseListAddress
} from './feed-source'

const alice = 'a'.repeat(64)
const bob = 'b'.repeat(64)
const npub = nip19.npubEncode(alice)
const nprofile = nip19.nprofileEncode({ pubkey: bob, relays: ['wss://relay.example'] })
const list = nip19.naddrEncode({ kind: 30000, pubkey: alice, identifier: 'friends' })

describe('parseFeedSource', () => {
  it.each([alice, npub, `nostr:${npub}`, `https://njump.me/${npub}`, `  ${npub}\n`])(
    'recognizes a person: %j',
    (input) => expect(parseFeedSource(input)).toMatchObject({ pubkeys: [alice], query: '' })
  )

  it('takes several people at once, each only once', () => {
    expect(parseFeedSource(`${npub}, ${nprofile}\n${npub}`).pubkeys).toEqual([alice, bob])
  })

  it('recognizes lists of people, but no other addresses', () => {
    expect(parseFeedSource(`nostr:${list}`)).toMatchObject({ listId: list, pubkeys: [] })
    const article = nip19.naddrEncode({ kind: 30023, pubkey: alice, identifier: 'x' })
    expect(parseFeedSource(article)).toEqual({
      hashtags: [],
      pubkeys: [],
      listId: undefined,
      query: ''
    })
  })

  it('takes several hashtags, also next to a person', () => {
    expect(parseFeedSource('#memes #Meme,#memestr #memes')).toMatchObject({
      hashtags: ['memes', 'meme', 'memestr'],
      query: ''
    })
    expect(parseFeedSource(`#gm ${npub}`)).toMatchObject({ hashtags: ['gm'], pubkeys: [alice] })
    expect(parseFeedSource(`https://njump.me/${npub}#top`).hashtags).toEqual([])
  })

  it.each([
    ['relay.example', 'wss://relay.example/'],
    ['relay.example:8080/path', 'wss://relay.example:8080/path'],
    ['ws://localhost:7777', 'ws://localhost:7777/'],
    // Some relays serve one person's view under their npub.
    [`wss://filter.example/${npub}`, `wss://filter.example/${npub}`]
  ])('recognizes a relay: %s', (input, relayUrl) => {
    expect(parseFeedSource(input)).toMatchObject({ relayUrl, pubkeys: [], query: '' })
  })

  it.each([
    nip19.nsecEncode(new Uint8Array(32).fill(1)),
    `my key: ${nip19.nsecEncode(new Uint8Array(32).fill(1)).toUpperCase()}`,
    'nostr+walletconnect://abc?secret=def',
    'bunker://abc?secret=def',
    'relay.example/private-token',
    'relay/private-token',
    'relay.example?user=alice@example.org&token=private',
    'AB'.repeat(32),
    'one two three four five six seven eight nine ten eleven twelve'
  ])('never searches for what may be a secret: %s', (input) => {
    expect(parseFeedSource(input).query).toBe('')
  })

  it.each(['alice', 'alice smith', 'alice@example.com', 'relay.', 'npub1broken'])(
    'searches for anything else: %s',
    (input) => expect(parseFeedSource(input)).toMatchObject({ pubkeys: [], relayUrl: undefined })
  )

  it.each(['wss://', 'wss://relay example', ''])('does not throw on %j', (input) => {
    expect(parseFeedSource(input).relayUrl).toBeUndefined()
  })
})

describe('feed filters', () => {
  const empty = { hashtags: [], pubkeys: [], lists: [], relays: [] }
  const relay = 'wss://relay.example/'

  it.each([
    [{ ...empty, hashtags: ['a'] }, 'hashtag'],
    [{ ...empty, pubkeys: [alice, bob] }, 'people'],
    [{ ...empty, lists: [{ id: list, name: 'Friends' }] }, 'list'],
    [{ ...empty, relays: [relay] }, 'relay'],
    [{ ...empty, hashtags: ['a', 'b'] }, 'filter'],
    [{ ...empty, hashtags: ['a'], relays: [relay] }, 'filter'],
    [{ ...empty, pubkeys: [alice], lists: [{ id: list }] }, 'filter']
  ])('turns %j into a %s feed and back', (filter, feedType) => {
    const feedInfo = getFeedInfoFromFilter(filter)
    expect(feedInfo?.feedType).toBe(feedType)
    expect(getFeedFilter(feedInfo)).toEqual(filter)
  })

  it('repairs a stored filter and rejects one with nothing usable', () => {
    expect(
      normalizeFeedFilter({
        hashtags: ['#Memes', 'memes', 1, ''],
        pubkeys: [alice, 'x', null],
        lists: [null, { id: 'x' }, { id: list, name: 5 }],
        relays: ['wss://relay.example', relay, 'https://relay.example', 3]
      })
    ).toEqual({ hashtags: ['memes'], pubkeys: [alice], lists: [{ id: list }], relays: [relay] })
    for (const value of [null, 'x', {}, { hashtags: 'memes' }, { pubkeys: ['x'] }]) {
      expect(normalizeFeedFilter(value)).toBeNull()
    }
  })
})

it("addresses someone's follow list", () => {
  expect(parseListAddress(getFollowListAddress(alice))).toMatchObject({ kind: 3, pubkey: alice })
})
