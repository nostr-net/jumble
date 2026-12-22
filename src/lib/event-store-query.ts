import type { Event, Filter } from 'nostr-tools'

export const EVENT_CREATED_AT_INDEX = 'createdAtIndex'
export const EVENT_AUTHOR_CREATED_AT_INDEX = 'authorCreatedAtIndex'
export const EVENT_KIND_CREATED_AT_INDEX = 'kindCreatedAtIndex'
export const EVENT_TAG_INDEX = 'tagIndex'

// created_at is part of each multiEntry key so one tag value can be read newest-first.
export type TEventTagIndexKey = [tagToken: string, createdAt: number]

export type TEventStoreTimeBounds = {
  since?: number
  until?: number
}

export type TEventStoreStreamPlan =
  | ({ index: typeof EVENT_CREATED_AT_INDEX } & TEventStoreTimeBounds)
  | ({ index: typeof EVENT_AUTHOR_CREATED_AT_INDEX; key: string } & TEventStoreTimeBounds)
  | ({ index: typeof EVENT_KIND_CREATED_AT_INDEX; key: number } & TEventStoreTimeBounds)
  | ({ index: typeof EVENT_TAG_INDEX; token: string } & TEventStoreTimeBounds)

export type TEventStoreQueryPlan =
  | { type: 'empty' }
  | { type: 'ids'; ids: string[] }
  | { type: 'streams'; streams: TEventStoreStreamPlan[] }

export type TEventStreamEntry<T> = {
  value: T
  createdAt: number
  primaryKey: string
}

export type TEventStoreStream<T> = {
  next: () => Promise<TEventStreamEntry<T> | null>
}

class BinaryHeap<T> {
  private readonly items: T[] = []

  constructor(private readonly compare: (a: T, b: T) => number) {}

  get size(): number {
    return this.items.length
  }

  push(item: T): void {
    this.items.push(item)
    let index = this.items.length - 1
    while (index > 0) {
      const parentIndex = (index - 1) >> 1
      if (this.compare(this.items[index], this.items[parentIndex]) >= 0) break
      const parent = this.items[parentIndex]
      this.items[parentIndex] = this.items[index]
      this.items[index] = parent
      index = parentIndex
    }
  }

  pop(): T | undefined {
    if (!this.items.length) return undefined
    const first = this.items[0]
    const last = this.items.pop()!
    if (!this.items.length) return first

    this.items[0] = last
    let index = 0
    for (;;) {
      const leftIndex = index * 2 + 1
      const rightIndex = leftIndex + 1
      let smallestIndex = index
      if (
        leftIndex < this.items.length &&
        this.compare(this.items[leftIndex], this.items[smallestIndex]) < 0
      ) {
        smallestIndex = leftIndex
      }
      if (
        rightIndex < this.items.length &&
        this.compare(this.items[rightIndex], this.items[smallestIndex]) < 0
      ) {
        smallestIndex = rightIndex
      }
      if (smallestIndex === index) break
      const smallest = this.items[smallestIndex]
      this.items[smallestIndex] = this.items[index]
      this.items[index] = smallest
      index = smallestIndex
    }
    return first
  }
}

export function createTagIndexToken(tagName: string, value: string): string {
  const normalizedValue = tagName === 't' ? value.toLowerCase() : value
  return `${tagName}:${normalizedValue}`
}

export function createEventTagIndexKeys(
  event: Pick<Event, 'created_at' | 'tags'>
): TEventTagIndexKey[] {
  const seenTokens = new Set<string>()
  const keys: TEventTagIndexKey[] = []
  // Rows cached by older versions were not shape-checked, and a throw here would
  // abort the database upgrade that backfills them.
  if (!Array.isArray(event.tags)) return keys
  for (const tag of event.tags as unknown[]) {
    if (!Array.isArray(tag)) continue
    const [tagName, tagValue] = tag as unknown[]
    if (typeof tagName !== 'string' || tagName.length !== 1) continue
    if (typeof tagValue !== 'string') continue
    const token = createTagIndexToken(tagName, tagValue)
    if (seenTokens.has(token)) continue
    seenTokens.add(token)
    keys.push([token, event.created_at])
  }
  return keys
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values))
}

function getTagSelectors(filter: Filter): { name: string; values: string[] }[] {
  const selectors: { name: string; values: string[] }[] = []
  for (const [key, values] of Object.entries(filter) as [string, string[] | undefined][]) {
    if (!key.startsWith('#') || values === undefined) continue
    selectors.push({ name: key.slice(1), values })
  }
  return selectors
}

function compareTagSelectorSelectivity(
  a: { name: string; values: string[] },
  b: { name: string; values: string[] }
): number {
  // Topic tags are usually broader than reference tags. Between the same kind of
  // tag, fewer alternatives mean a narrower candidate union.
  const topicRank = (a.name === 't' ? 1 : 0) - (b.name === 't' ? 1 : 0)
  if (topicRank !== 0) return topicRank
  if (a.values.length !== b.values.length) return a.values.length - b.values.length
  if (a.name === b.name) return 0
  return a.name < b.name ? -1 : 1
}

export function planEventStoreQuery(filter: Filter): TEventStoreQueryPlan {
  const tagSelectors = getTagSelectors(filter)
  if (
    [filter.ids, filter.kinds, filter.authors].some((values) => values?.length === 0) ||
    tagSelectors.some(({ values }) => values.length === 0)
  ) {
    return { type: 'empty' }
  }

  const bounds: TEventStoreTimeBounds = {}
  if (filter.since) bounds.since = filter.since
  if (filter.until) bounds.until = filter.until
  if (bounds.since !== undefined && bounds.until !== undefined && bounds.since > bounds.until) {
    return { type: 'empty' }
  }

  if (filter.ids) {
    return { type: 'ids', ids: unique(filter.ids) }
  }

  if (filter.authors) {
    return {
      type: 'streams',
      streams: unique(filter.authors).map((key) => ({
        index: EVENT_AUTHOR_CREATED_AT_INDEX,
        key,
        ...bounds
      }))
    }
  }

  const indexableTagSelectors = tagSelectors.filter(({ name }) => name.length === 1)
  if (indexableTagSelectors.length) {
    let selected = indexableTagSelectors[0]
    for (let i = 1; i < indexableTagSelectors.length; i++) {
      if (compareTagSelectorSelectivity(indexableTagSelectors[i], selected) < 0) {
        selected = indexableTagSelectors[i]
      }
    }
    const tokens = unique(selected.values.map((value) => createTagIndexToken(selected.name, value)))
    return {
      type: 'streams',
      streams: tokens.map((token) => ({
        index: EVENT_TAG_INDEX,
        token,
        ...bounds
      }))
    }
  }

  if (filter.kinds) {
    return {
      type: 'streams',
      streams: unique(filter.kinds).map((key) => ({
        index: EVENT_KIND_CREATED_AT_INDEX,
        key,
        ...bounds
      }))
    }
  }

  return {
    type: 'streams',
    streams: [{ index: EVENT_CREATED_AT_INDEX, ...bounds }]
  }
}

/** Overlapping filters often need the same index range; read it only once. */
export function dedupeEventStoreStreams(streams: TEventStoreStreamPlan[]): TEventStoreStreamPlan[] {
  const byRange = new Map<string, TEventStoreStreamPlan>()
  for (const stream of streams) {
    const selector = 'key' in stream ? stream.key : 'token' in stream ? stream.token : null
    byRange.set(JSON.stringify([stream.index, selector, stream.since, stream.until]), stream)
  }
  return Array.from(byRange.values())
}

export function compareEventStreamEntries<T>(
  a: TEventStreamEntry<T>,
  b: TEventStreamEntry<T>
): number {
  if (a.createdAt > b.createdAt) return -1
  if (a.createdAt < b.createdAt) return 1
  if (a.primaryKey > b.primaryKey) return -1
  if (a.primaryKey < b.primaryKey) return 1
  return 0
}

export async function mergeEventStreams<T>({
  streams,
  limit,
  accept
}: {
  streams: readonly TEventStoreStream<T>[]
  limit: number
  accept: (value: T) => boolean
}): Promise<T[]> {
  if (limit <= 0 || streams.length === 0) return []

  const heads = await Promise.all(
    streams.map(async (stream) => ({
      stream,
      entry: await stream.next()
    }))
  )
  const heap = new BinaryHeap<{
    stream: TEventStoreStream<T>
    entry: TEventStreamEntry<T>
  }>((a, b) => compareEventStreamEntries(a.entry, b.entry))
  for (const head of heads) {
    if (head.entry) heap.push({ stream: head.stream, entry: head.entry })
  }
  const results: T[] = []
  const seenPrimaryKeys = new Set<string>()

  while (heap.size && results.length < limit) {
    const current = heap.pop()!
    const entry = current.entry
    if (!seenPrimaryKeys.has(entry.primaryKey)) {
      seenPrimaryKeys.add(entry.primaryKey)
      if (accept(entry.value)) {
        results.push(entry.value)
        if (results.length >= limit) break
      }
    }

    const nextEntry = await current.stream.next()
    if (nextEntry) {
      heap.push({ stream: current.stream, entry: nextEntry })
    }
  }

  return results
}
