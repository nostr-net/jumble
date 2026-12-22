import { nip19 } from 'nostr-tools'
import { describe, expect, it } from 'vitest'
import { getFollowListAddress, parseFeedSource, parseListAddress } from './feed-source'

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
    expect(parseFeedSource(article)).toEqual({ pubkeys: [], listId: undefined, query: '' })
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

it("addresses someone's follow list", () => {
  expect(parseListAddress(getFollowListAddress(alice))).toMatchObject({ kind: 3, pubkey: alice })
})
