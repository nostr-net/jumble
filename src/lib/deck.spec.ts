import { describe, expect, it } from 'vitest'
import { normalizeDeckState } from './deck'

const column = (id: unknown, feedInfo: unknown = null) => ({ id, feedInfo })

describe('normalizeDeckState', () => {
  it('keeps a valid state unchanged', () => {
    const state = {
      activeDeckId: 'b',
      decks: [
        { id: 'a', name: '', columns: [column('1', { feedType: 'following' })] },
        { id: 'b', name: 'B', columns: [column('2', { feedType: 'relays', id: 'set' })] }
      ]
    }
    expect(normalizeDeckState(state)).toEqual(state)
  })

  it('gives repeated deck and column ids new unique ids', () => {
    const result = normalizeDeckState({
      activeDeckId: 'a',
      decks: [
        { id: 'a', name: 'first', columns: [column('1'), column('1')] },
        { id: 'a', name: 'second', columns: [column('1')] }
      ]
    })!
    const ids = result.decks.flatMap((deck) => [deck.id, ...deck.columns.map(({ id }) => id)])
    expect(new Set(ids).size).toBe(5)
    expect(result.decks.map((deck) => deck.name)).toEqual(['first', 'second'])
    expect(result.activeDeckId).toBe('a')
  })

  it('keeps the usable people of a column', () => {
    const pubkey = 'a'.repeat(64)
    const result = normalizeDeckState({
      activeDeckId: 'a',
      decks: [
        {
          id: 'a',
          name: '',
          columns: [column('1', { feedType: 'people', pubkeys: [pubkey, 42, 'x', pubkey] })]
        }
      ]
    })
    expect(result?.decks[0].columns[0].feedInfo).toEqual({ feedType: 'people', pubkeys: [pubkey] })
  })

  it.each([
    { feedType: 'filter' },
    { feedType: 'filter', filter: { hashtags: [1] } },
    { feedType: 'people' },
    { feedType: 'people', pubkeys: ['x'] },
    { feedType: 'list', id: 'naddr1broken' },
    { feedType: 'hashtag', hashtag: 42 },
    { feedType: 'hashtag' },
    { feedType: 'relays' },
    { feedType: 'relay', id: '' },
    { feedType: 'unknown' },
    'following'
  ])('returns a column with unusable feed parameters to the picker: %j', (feedInfo) => {
    const result = normalizeDeckState({
      activeDeckId: 'a',
      decks: [{ id: 'a', name: '', columns: [column('1', feedInfo)] }]
    })
    expect(result?.decks[0].columns).toEqual([{ id: '1', feedInfo: null }])
  })

  it.each([undefined, null, 'x', [], { decks: {} }, { decks: [] }, { decks: [null] }])(
    'rejects unusable states: %j',
    (value) => expect(normalizeDeckState(value)).toBeUndefined()
  )
})
