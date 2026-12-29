import { describe, expect, it } from 'vitest'
import { COLUMN_HUES, normalizeDeckState, pickColumnHue } from './deck'

const column = (id: unknown, feedInfo: unknown = null, hue: unknown = 168) => ({
  id,
  feedInfo,
  hue
})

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

  it('gives columns without a usable colour one that no other column has', () => {
    const result = normalizeDeckState({
      decks: [{ id: 'a', columns: [{ id: '1' }, column('2', null, 212), column('3', null, 'x')] }]
    })!
    const hues = result.decks[0].columns.map(({ hue }) => hue)
    expect(hues[1]).toBe(212)
    expect(new Set(hues).size).toBe(3)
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
    expect(result?.decks[0].columns).toEqual([column('1')])
  })

  it.each([undefined, null, 'x', [], { decks: {} }, { decks: [] }, { decks: [null] }])(
    'rejects unusable states: %j',
    (value) => expect(normalizeDeckState(value)).toBeUndefined()
  )
})

describe('pickColumnHue', () => {
  it('starts with the first unused hue and then fills the least used one', () => {
    expect(pickColumnHue([])).toBe(COLUMN_HUES[0])
    expect(pickColumnHue([{ hue: COLUMN_HUES[0] }])).toBe(COLUMN_HUES[1])
    expect(pickColumnHue(COLUMN_HUES.map((hue) => ({ hue })))).toBe(COLUMN_HUES[0])
    expect(pickColumnHue([...COLUMN_HUES.map((hue) => ({ hue })), { hue: COLUMN_HUES[0] }])).toBe(
      COLUMN_HUES[1]
    )
  })
})
