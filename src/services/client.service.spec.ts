// @vitest-environment jsdom

import { ExtendedKind } from '@/constants'
import { matchFilter, nip19, type Event, type Filter } from 'nostr-tools'
import { afterEach, expect, it, vi } from 'vitest'
import client from './client.service'

vi.mock('./indexed-db.service', () => ({
  default: {
    getEventById: vi.fn().mockResolvedValue(undefined),
    iterateProfileEvents: vi.fn().mockResolvedValue(undefined),
    putEvents: vi.fn()
  }
}))

vi.mock('./relay-observation.service', () => ({
  default: { record: vi.fn() }
}))

afterEach(() => vi.restoreAllMocks())

const makeTimelineEvent = (id: string, created_at: number): Event => ({
  id: id.repeat(64),
  pubkey: 'e'.repeat(64),
  created_at,
  kind: 1,
  tags: [],
  content: '',
  sig: ''
})

it('completes a partially cached second before advancing a merged notification timeline', async () => {
  const pubkey = 'a'.repeat(64)
  const relays = ['wss://example.com/']
  const authorTags = ['p', 'P']
  const events = [42, 41, 40].flatMap((created_at) =>
    Array.from({ length: created_at === 40 ? 2 : 120 }, (_, index): Event => ({
      id: (created_at * 1000 + index).toString(16).padStart(64, '0'),
      pubkey: 'b'.repeat(64),
      created_at,
      kind: ExtendedKind.COMMENT,
      tags: [[authorTags[index % 2], pubkey]],
      content: '',
      sig: ''
    }))
  )

  const subscriptions = vi
    .spyOn(client, 'subscribe')
    .mockImplementation((_urls, filters, handlers) => {
      for (const filter of Array.isArray(filters) ? filters : [filters]) {
        for (const event of events
          .filter((event) => matchFilter(filter, event))
          .slice(0, filter.limit)) {
          handlers.onevent?.(event)
        }
      }
      queueMicrotask(() => handlers.oneose?.(true))
      return { close: vi.fn() }
    })

  const onEvents = vi.fn()
  const { closer, timelineKey } = await client.subscribeTimeline(
    [
      { urls: relays, filter: { '#p': [pubkey], kinds: [ExtendedKind.COMMENT], limit: 100 } },
      { urls: relays, filter: { '#P': [pubkey], kinds: [ExtendedKind.COMMENT], limit: 100 } }
    ],
    { onEvents, onNew: vi.fn() }
  )

  try {
    expect(onEvents).toHaveBeenLastCalledWith(events.slice(0, 120), true)

    const secondPage = await client.loadMoreTimeline(timelineKey, 41, 100)
    expect(secondPage).toEqual(events.slice(120, 240))
    const pageFilters = subscriptions.mock.calls.slice(2).map(([, filter]) => filter as Filter)
    expect(pageFilters).toHaveLength(2)
    expect(pageFilters).toEqual(
      expect.arrayContaining([expect.objectContaining({ until: 41, limit: 100 })])
    )
    expect(pageFilters.every(({ until, limit }) => until === 41 && limit === 100)).toBe(true)

    await expect(client.loadMoreTimeline(timelineKey, 40, 100)).resolves.toEqual(events.slice(240))

    // Repeating the same request still returns those events once.
    await expect(client.loadMoreTimeline(timelineKey, 41, 100)).resolves.toEqual(secondPage)
  } finally {
    closer()
  }
})

it.each([true, false])(
  'uses the subscription ordering to handle the page boundary (sort: %s)',
  async (needSort) => {
    const [oldest, boundaryFirst, newest, boundarySecond] = [29, 30, 31, 30].map(
      (created_at, index): Event => ({
        id: String(index + 1).repeat(64),
        pubkey: 'c'.repeat(64),
        created_at,
        kind: 1,
        tags: [],
        content: '',
        sig: ''
      })
    )
    const relayOrder = [oldest, boundaryFirst, newest, boundarySecond]
    vi.spyOn(client, 'subscribe').mockImplementation((_urls, _filter, handlers) => {
      relayOrder.forEach((event) => handlers.onevent?.(event))
      queueMicrotask(() => handlers.oneose?.(true))
      return { close: vi.fn() }
    })
    const onEvents = vi.fn()
    const { closer } = await client.subscribeTimeline(
      [{ urls: ['wss://feed.example/'], filter: { kinds: [1], limit: 2 } }],
      { onEvents, onNew: vi.fn() },
      { needSort }
    )
    try {
      expect(onEvents).toHaveBeenLastCalledWith(
        needSort ? [newest, boundaryFirst, boundarySecond] : relayOrder,
        true
      )
    } finally {
      closer()
    }
  }
)

it('shares identical timeline subscriptions with reference counting', async () => {
  const relays = ['wss://shared-feed.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  const close = vi.fn()
  const subscriptions = vi
    .spyOn(client, 'subscribe')
    .mockImplementation((_urls, _filter, handlers) => {
      handlersList.push(handlers)
      return { close }
    })
  const firstOnEvents = vi.fn()
  const secondOnEvents = vi.fn()
  const firstOnNew = vi.fn()
  const secondOnNew = vi.fn()

  const [first, second] = await Promise.all([
    client.subscribeTimeline([{ urls: relays, filter }], {
      onEvents: firstOnEvents,
      onNew: firstOnNew
    }),
    client.subscribeTimeline([{ urls: relays, filter }], {
      onEvents: secondOnEvents,
      onNew: secondOnNew
    })
  ])

  try {
    expect(subscriptions).toHaveBeenCalledTimes(1)

    const initial = makeTimelineEvent('1', 100)
    handlersList[0].onevent?.(initial)
    handlersList[0].oneose?.(true)
    expect(firstOnEvents).toHaveBeenLastCalledWith([initial], true)
    expect(secondOnEvents).toHaveBeenLastCalledWith([initial], true)

    first.closer()
    first.closer()
    expect(close).not.toHaveBeenCalled()

    const live = makeTimelineEvent('2', Math.floor(Date.now() / 1000) + 60)
    handlersList[0].onevent?.(live)
    expect(firstOnNew).not.toHaveBeenCalled()
    expect(secondOnNew).toHaveBeenCalledTimes(1)
    expect(secondOnNew).toHaveBeenCalledWith(live)
  } finally {
    first.closer()
    second.closer()
  }

  expect(close).toHaveBeenCalledTimes(1)
  second.closer()
  expect(close).toHaveBeenCalledTimes(1)
})

it('replays loaded events with eosed to a later identical subscriber', async () => {
  const relays = ['wss://shared-replay.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  const subscriptions = vi
    .spyOn(client, 'subscribe')
    .mockImplementation((_urls, _filter, handlers) => {
      handlersList.push(handlers)
      return { close: vi.fn() }
    })
  const firstOnEvents = vi.fn()
  const first = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: firstOnEvents,
    onNew: vi.fn()
  })

  const initial = makeTimelineEvent('3', 100)
  handlersList[0].onevent?.(initial)
  handlersList[0].oneose?.(true)

  const secondOnEvents = vi.fn()
  const second = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: secondOnEvents,
    onNew: vi.fn()
  })

  try {
    expect(subscriptions).toHaveBeenCalledTimes(1)
    expect(secondOnEvents).toHaveBeenCalledTimes(1)
    expect(secondOnEvents).toHaveBeenCalledWith([initial], true)
  } finally {
    first.closer()
    second.closer()
  }
})

it('stops callbacks for a subscriber detached after setup before EOSE', async () => {
  const relays = ['wss://shared-detach.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  const close = vi.fn()
  vi.spyOn(client, 'subscribe').mockImplementation((_urls, _filter, handlers) => {
    handlersList.push(handlers)
    return { close }
  })
  const firstOnEvents = vi.fn()
  const secondOnEvents = vi.fn()
  const [first, second] = await Promise.all([
    client.subscribeTimeline([{ urls: relays, filter }], {
      onEvents: firstOnEvents,
      onNew: vi.fn()
    }),
    client.subscribeTimeline([{ urls: relays, filter }], {
      onEvents: secondOnEvents,
      onNew: vi.fn()
    })
  ])

  try {
    first.closer()
    const initial = makeTimelineEvent('4', 100)
    handlersList[0].onevent?.(initial)
    handlersList[0].oneose?.(true)

    expect(firstOnEvents).not.toHaveBeenCalled()
    expect(secondOnEvents).toHaveBeenLastCalledWith([initial], true)
    expect(close).not.toHaveBeenCalled()
  } finally {
    first.closer()
    second.closer()
  }
  expect(close).toHaveBeenCalledTimes(1)
})

it('only includes delivered new events in a late subscriber snapshot', async () => {
  const relays = ['wss://shared-post-eose.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  vi.spyOn(client, 'subscribe').mockImplementation((_urls, _filter, handlers) => {
    handlersList.push(handlers)
    return { close: vi.fn() }
  })
  const first = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: vi.fn(),
    onNew: vi.fn()
  })

  const initial = makeTimelineEvent('5', 100)
  handlersList[0].onevent?.(initial)
  handlersList[0].oneose?.(true)
  const old = makeTimelineEvent('6', 99)
  const live = makeTimelineEvent('7', Math.floor(Date.now() / 1000) + 60)
  handlersList[0].onevent?.(old)
  handlersList[0].onevent?.(live)

  const secondOnEvents = vi.fn()
  const second = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: secondOnEvents,
    onNew: vi.fn()
  })

  try {
    expect(secondOnEvents).toHaveBeenLastCalledWith([live, initial], true)
  } finally {
    first.closer()
    second.closer()
  }
})

it('puts post-EOSE events first in an unsorted late subscriber snapshot', async () => {
  const relays = ['wss://shared-unsorted.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  vi.spyOn(client, 'subscribe').mockImplementation((_urls, _filter, handlers) => {
    handlersList.push(handlers)
    return { close: vi.fn() }
  })
  const now = Math.floor(Date.now() / 1000)
  const first = await client.subscribeTimeline(
    [{ urls: relays, filter }],
    { onEvents: vi.fn(), onNew: vi.fn() },
    { needSort: false }
  )

  const initial = makeTimelineEvent('8', now + 120)
  handlersList[0].onevent?.(initial)
  handlersList[0].oneose?.(true)
  const live = makeTimelineEvent('9', now + 60)
  handlersList[0].onevent?.(live)

  const secondOnEvents = vi.fn()
  const second = await client.subscribeTimeline(
    [{ urls: relays, filter }],
    { onEvents: secondOnEvents, onNew: vi.fn() },
    { needSort: false }
  )

  try {
    expect(secondOnEvents).toHaveBeenLastCalledWith([live, initial], true)
  } finally {
    first.closer()
    second.closer()
  }
})

it('evicts a shared subscription after a relay closes', async () => {
  const relays = ['wss://closing-a.example/', 'wss://closing-b.example/']
  const filter = { kinds: [1], limit: 10 }
  const handlersList: Parameters<typeof client.subscribe>[2][] = []
  const subscriptions = vi
    .spyOn(client, 'subscribe')
    .mockImplementation((_urls, _filter, handlers) => {
      handlersList.push(handlers)
      return { close: vi.fn() }
    })
  const first = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: vi.fn(),
    onNew: vi.fn()
  })

  handlersList[0].onclose?.(relays[0], 'closed')
  const second = await client.subscribeTimeline([{ urls: relays, filter }], {
    onEvents: vi.fn(),
    onNew: vi.fn()
  })

  try {
    expect(subscriptions).toHaveBeenCalledTimes(2)
  } finally {
    first.closer()
    second.closer()
  }
})

it('does not share subscriptions with different storage behavior', async () => {
  const relays = ['wss://different-storage.example/']
  const filter = { kinds: [1], limit: 10 }
  const subscriptions = vi.spyOn(client, 'subscribe').mockImplementation(() => ({ close: vi.fn() }))

  const [first, second] = await Promise.all([
    client.subscribeTimeline([{ urls: relays, filter }], { onEvents: vi.fn(), onNew: vi.fn() }),
    client.subscribeTimeline(
      [{ urls: relays, filter }],
      { onEvents: vi.fn(), onNew: vi.fn() },
      { needSaveToDb: true }
    )
  ])

  try {
    expect(subscriptions).toHaveBeenCalledTimes(2)
  } finally {
    first.closer()
    second.closer()
  }
})

it('retries a missing notification target and keeps the event once found', async () => {
  const target: Event = {
    id: 'a'.repeat(64),
    pubkey: 'b'.repeat(64),
    kind: 1,
    created_at: 10,
    tags: [],
    content: 'Target',
    sig: ''
  }
  const owner = client as unknown as { _fetchEvent: (id: string) => Promise<Event | undefined> }
  const fetch = vi
    .spyOn(owner, '_fetchEvent')
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue(target)
  const id = nip19.neventEncode({ id: target.id })

  await expect(client.fetchEvent(id)).resolves.toBeUndefined()
  await expect(client.fetchEvent(id)).resolves.toEqual(target)
  await expect(client.fetchEvent(id)).resolves.toEqual(target)
  expect(fetch).toHaveBeenCalledTimes(2)
})

function mockStreams() {
  const handlers: Parameters<typeof client.subscribe>[2][] = []
  vi.spyOn(client, 'subscribe').mockImplementation((_urls, _filter, value) => {
    handlers.push(value)
    return { close: vi.fn() }
  })
  return handlers
}

it('sends a fresh REQ for a forced refresh without disconnecting the other listener', async () => {
  const request = [{ urls: ['wss://force.example/'], filter: { kinds: [1], limit: 10 } }]
  const handlers = mockStreams()
  const otherOnNew = vi.fn()
  const other = await client.subscribeTimeline(
    request,
    { onEvents: vi.fn(), onNew: otherOnNew },
    { needSort: false }
  )
  handlers[0].onevent?.(makeTimelineEvent('1', 100))
  handlers[0].oneose?.(true)

  const onEvents = vi.fn()
  const refreshed = await client.subscribeTimeline(
    request,
    { onEvents, onNew: vi.fn() },
    { needSort: false, forceRefresh: true }
  )
  expect(handlers).toHaveLength(2)
  expect(onEvents).not.toHaveBeenCalled()
  const reranked = makeTimelineEvent('2', 90)
  handlers[1].onevent?.(reranked)
  handlers[1].oneose?.(true)
  expect(onEvents).toHaveBeenLastCalledWith([reranked], true)

  handlers[0].onevent?.(makeTimelineEvent('3', Math.floor(Date.now() / 1000) + 60))
  expect(otherOnNew).toHaveBeenCalledOnce()
  other.closer()
  refreshed.closer()
})

it('pages a late subscriber after its timeline metadata was evicted', async () => {
  const request = [{ urls: ['wss://evicted.example/'], filter: { kinds: [1], limit: 1 } }]
  const handlers = mockStreams()
  const first = await client.subscribeTimeline(request, { onEvents: vi.fn(), onNew: vi.fn() })
  handlers[0].onevent?.(makeTimelineEvent('1', 100))
  handlers[0].oneose?.(true)
  ;(client as unknown as { timelines: Map<string, unknown> }).timelines.clear()

  const late = await client.subscribeTimeline(request, { onEvents: vi.fn(), onNew: vi.fn() })
  const page = client.loadMoreTimeline(late.timelineKey, 99, 1)
  await vi.waitFor(() => expect(handlers).toHaveLength(2))
  const older = makeTimelineEvent('2', 50)
  handlers[1].onevent?.(older)
  handlers[1].oneose?.(true)
  await expect(page).resolves.toEqual([older])
  first.closer()
  late.closer()
})

it('does not share a stream that is waiting for login', async () => {
  const request = [{ urls: ['wss://login.example/'], filter: { kinds: [1], limit: 10 } }]
  const handlers = mockStreams()
  const startLogin = vi.fn()
  const callbacks = { onEvents: vi.fn(), onNew: vi.fn() }
  const first = await client.subscribeTimeline(request, callbacks, { startLogin })
  handlers[0].startLogin?.()
  expect(startLogin).toHaveBeenCalledOnce()
  const second = await client.subscribeTimeline(request, callbacks, { startLogin })
  expect(handlers).toHaveLength(2)
  first.closer()
  second.closer()
})

it('uses the EOSE receipt time as the live cutoff', async () => {
  const request = [{ urls: ['wss://cutoff.example/'], filter: { kinds: [1], limit: 10 } }]
  const handlers = mockStreams()
  const onNew = vi.fn()
  const sub = await client.subscribeTimeline(request, { onEvents: vi.fn(), onNew })
  // Verification delayed the callback for an EOSE received five seconds ago.
  const receivedAt = Date.now() - 5_000
  handlers[0].oneose?.(true, receivedAt)
  const live = makeTimelineEvent('4', Math.floor(receivedAt / 1000) + 1)
  handlers[0].onevent?.(live)
  expect(onNew).toHaveBeenCalledExactlyOnceWith(live)
  sub.closer()
})
