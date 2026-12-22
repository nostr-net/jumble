import type { Event } from 'nostr-tools'
import { matchFilters } from 'nostr-tools'
import { describe, expect, it } from 'vitest'
import {
  compareEventStreamEntries,
  createEventTagIndexKeys,
  dedupeEventStoreStreams,
  EVENT_AUTHOR_CREATED_AT_INDEX,
  EVENT_CREATED_AT_INDEX,
  EVENT_KIND_CREATED_AT_INDEX,
  EVENT_TAG_INDEX,
  mergeEventStreams,
  planEventStoreQuery,
  type TEventStoreStream
} from './event-store-query'

function event(id: string, createdAt: number, overrides: Partial<Event> = {}): Event {
  return {
    id,
    pubkey: 'author',
    kind: 1,
    created_at: createdAt,
    tags: [],
    content: '',
    sig: '',
    ...overrides
  }
}

function streamFromEvents(events: Event[], calls?: { count: number }): TEventStoreStream<Event> {
  const entries = events.map((value) => ({
    value,
    createdAt: value.created_at,
    primaryKey: value.id
  }))
  let position = 0
  return {
    next: async () => {
      if (calls) calls.count++
      return entries[position++] ?? null
    }
  }
}

describe('createEventTagIndexKeys', () => {
  it('indexes single-letter tags and lowercases topic values', () => {
    const item = event('id', 123, {
      tags: [
        ['t', 'Bitcoin'],
        ['e', 'event-id'],
        ['p', 'Author'],
        ['t', 'bitcoin'],
        ['longer', 'ignored']
      ]
    })

    expect(createEventTagIndexKeys(item)).toEqual([
      ['t:bitcoin', 123],
      ['e:event-id', 123],
      ['p:Author', 123]
    ])
  })
})

describe('planEventStoreQuery', () => {
  it('uses direct gets for ids', () => {
    expect(planEventStoreQuery({ ids: ['b', 'a', 'b'], kinds: [1] })).toEqual({
      type: 'ids',
      ids: ['b', 'a']
    })
  })

  it('prefers author streams over tag and kind selectors with time bounds', () => {
    expect(
      planEventStoreQuery({
        authors: ['a', 'b', 'a'],
        kinds: [1],
        '#t': ['bitcoin'],
        since: 10,
        until: 20
      })
    ).toEqual({
      type: 'streams',
      streams: [
        { index: EVENT_AUTHOR_CREATED_AT_INDEX, key: 'a', since: 10, until: 20 },
        { index: EVENT_AUTHOR_CREATED_AT_INDEX, key: 'b', since: 10, until: 20 }
      ]
    })
  })

  it('uses normalized tag streams before kinds', () => {
    expect(planEventStoreQuery({ '#t': ['Bitcoin', 'bitcoin'], kinds: [1], since: 10 })).toEqual({
      type: 'streams',
      streams: [{ index: EVENT_TAG_INDEX, token: 't:bitcoin', since: 10 }]
    })
  })

  it('chooses a reference tag over a broader topic tag', () => {
    const plan = planEventStoreQuery({
      '#t': ['bitcoin'],
      '#e': ['one', 'two'],
      kinds: [1]
    })

    expect(plan).toEqual({
      type: 'streams',
      streams: [
        { index: EVENT_TAG_INDEX, token: 'e:one' },
        { index: EVENT_TAG_INDEX, token: 'e:two' }
      ]
    })
  })

  it('falls back to kinds and then to created_at', () => {
    expect(planEventStoreQuery({ kinds: [1, 6, 1], until: 20 })).toEqual({
      type: 'streams',
      streams: [
        { index: EVENT_KIND_CREATED_AT_INDEX, key: 1, until: 20 },
        { index: EVENT_KIND_CREATED_AT_INDEX, key: 6, until: 20 }
      ]
    })
    expect(planEventStoreQuery({ since: 10 })).toEqual({
      type: 'streams',
      streams: [{ index: EVENT_CREATED_AT_INDEX, since: 10 }]
    })
    expect(planEventStoreQuery({ '#long': ['x'], kinds: [1] })).toEqual({
      type: 'streams',
      streams: [{ index: EVENT_KIND_CREATED_AT_INDEX, key: 1 }]
    })
  })

  it('plans no reads for empty or impossible selectors', () => {
    expect(planEventStoreQuery({ authors: [] })).toEqual({ type: 'empty' })
    expect(planEventStoreQuery({ '#e': [] })).toEqual({ type: 'empty' })
    expect(planEventStoreQuery({ since: 20, until: 10 })).toEqual({ type: 'empty' })
  })
})

describe('mergeEventStreams', () => {
  it('merges rows newest-first across many streams', async () => {
    const rows = [
      event('a9', 9),
      event('b8', 8),
      event('c7', 7),
      event('c6', 6),
      event('d5', 5),
      event('b4', 4),
      event('a1', 1)
    ]
    const merged = await mergeEventStreams({
      streams: [
        streamFromEvents([rows[0], rows[6]]),
        streamFromEvents([rows[1], rows[5]]),
        streamFromEvents([rows[2], rows[3]]),
        streamFromEvents([rows[4]])
      ],
      limit: 10,
      accept: () => true
    })

    expect(merged).toEqual(rows)
  })

  it('merges newest-first with descending-id timestamp tie-breaks', async () => {
    const older = event('a-older', 5)
    const lowTie = event('m-tie', 10)
    const middle = event('b-middle', 7)
    const highTie = event('z-tie', 10)

    const merged = await mergeEventStreams({
      streams: [streamFromEvents([lowTie, older]), streamFromEvents([highTie, middle])],
      limit: 10,
      accept: () => true
    })

    expect(merged).toEqual([highTie, lowTie, middle, older])
  })

  it('honors planned since and until bounds when merging author streams', async () => {
    const filter = { authors: ['a', 'b'], since: 10, until: 20 }
    const plan = planEventStoreQuery(filter)
    if (plan.type !== 'streams') throw new Error('expected streams plan')
    const allEvents = [
      event('a-old', 9, { pubkey: 'a' }),
      event('a-low', 10, { pubkey: 'a' }),
      event('a-high', 21, { pubkey: 'a' }),
      event('b-mid', 15, { pubkey: 'b' }),
      event('b-high', 21, { pubkey: 'b' })
    ]
    const streams = plan.streams.map((streamPlan) => {
      if (streamPlan.index !== EVENT_AUTHOR_CREATED_AT_INDEX) {
        throw new Error('expected author stream')
      }
      const bounded = allEvents
        .filter(
          (item) =>
            item.pubkey === streamPlan.key &&
            item.created_at >= (streamPlan.since ?? -Infinity) &&
            item.created_at <= (streamPlan.until ?? Infinity)
        )
        .map((value) => ({
          value,
          createdAt: value.created_at,
          primaryKey: value.id
        }))
        .sort(compareEventStreamEntries)
        .map((entry) => entry.value)
      return streamFromEvents(bounded)
    })

    const merged = await mergeEventStreams({
      streams,
      limit: 10,
      accept: (item) => matchFilters([filter], item)
    })

    expect(merged.map((item) => item.id)).toEqual(['b-mid', 'a-low'])
  })

  it('re-checks candidates and de-duplicates rows shared by streams', async () => {
    const wrongKind = event('wrong-kind', 30, { pubkey: 'a', kind: 2 })
    const shared = event('shared', 20, { pubkey: 'a', kind: 1 })
    const filter = { authors: ['a'], kinds: [1] }

    const merged = await mergeEventStreams({
      streams: [streamFromEvents([wrongKind, shared]), streamFromEvents([shared])],
      limit: 10,
      accept: (item) => matchFilters([filter], item)
    })

    expect(merged).toEqual([shared])
  })

  it('stops advancing streams as soon as the limit is filled', async () => {
    const callsA = { count: 0 }
    const callsB = { count: 0 }
    const a1 = event('a1', 1)
    const a4 = event('a4', 4)
    const a5 = event('a5', 5)
    const b2 = event('b2', 2)
    const b3 = event('b3', 3)

    const merged = await mergeEventStreams({
      streams: [streamFromEvents([a5, a4, a1], callsA), streamFromEvents([b3, b2], callsB)],
      limit: 2,
      accept: () => true
    })

    expect(merged).toEqual([a5, a4])
    expect(callsA.count).toBe(2)
    expect(callsB.count).toBe(1)
  })

  it('does not read a stream for a zero limit', async () => {
    const calls = { count: 0 }

    await expect(
      mergeEventStreams({
        streams: [streamFromEvents([event('a', 1)], calls)],
        limit: 0,
        accept: () => true
      })
    ).resolves.toEqual([])
    expect(calls.count).toBe(0)
  })
})

describe('stored rows and overlapping filters', () => {
  it('skips malformed cached tags without losing valid ones', () => {
    const tags = [['t', 42], null, 'x', [], [7, 'v'], ['e'], ['t', 'Nostr']]
    expect(createEventTagIndexKeys({ created_at: 1, tags: tags as unknown as string[][] })).toEqual(
      [['t:nostr', 1]]
    )
    expect(createEventTagIndexKeys({ created_at: 1 } as never)).toEqual([])
  })

  it('opens one stream per index range', () => {
    const streams = [{ authors: ['a', 'b'] }, { authors: ['b'] }, { authors: ['b'], since: 5 }]
      .map((filter) => planEventStoreQuery(filter))
      .flatMap((plan) => (plan.type === 'streams' ? plan.streams : []))
    expect(dedupeEventStoreStreams(streams)).toEqual([
      { index: EVENT_AUTHOR_CREATED_AT_INDEX, key: 'a' },
      { index: EVENT_AUTHOR_CREATED_AT_INDEX, key: 'b' },
      { index: EVENT_AUTHOR_CREATED_AT_INDEX, key: 'b', since: 5 }
    ])
  })
})
