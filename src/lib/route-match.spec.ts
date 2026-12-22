import { describe, expect, it } from 'vitest'
import { createRouteMatcher } from './route-match'

describe('createRouteMatcher', () => {
  it('decodes parameters, including a relay URL inside one segment', () => {
    const relay = 'wss://relay.example/path?x=1'
    expect(createRouteMatcher('/relays/:url')(`/relays/${encodeURIComponent(relay)}`)).toEqual({
      url: relay
    })
    expect(createRouteMatcher('/user-aggregation/:feedId/:npub')('/user-aggregation/f/n')).toEqual({
      feedId: 'f',
      npub: 'n'
    })
  })

  it('matches whole paths only, ignoring case and a trailing slash', () => {
    const match = createRouteMatcher('/users/:id')
    expect(match('/Users/abc/')).toEqual({ id: 'abc' })
    expect(match('/users')).toBeNull()
    expect(match('/users/abc/relays')).toBeNull()
    expect(match('/x/users/abc')).toBeNull()
  })

  it('keeps a malformed escape instead of throwing', () => {
    expect(createRouteMatcher('/users/:id')('/users/50%')).toEqual({ id: '50%' })
  })
})
