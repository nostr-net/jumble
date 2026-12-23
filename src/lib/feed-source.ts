import { ExtendedKind } from '@/constants'
import { TFeedFilter, TFeedInfo } from '@/types'
import { kinds, nip19 } from 'nostr-tools'
import { isValidPubkey, userIdToPubkey } from './pubkey'
import { isWebsocketUrl, normalizeUrl } from './url'

/** Curated lists of people. A follow list (kind 3) opens the same way. */
export const PEOPLE_LIST_KINDS: number[] = [kinds.Followsets, ExtendedKind.FOLLOW_PACK]

export type TFeedSource = {
  hashtags: string[]
  pubkeys: string[]
  listId?: string
  relayUrl?: string
  /** Text to look people up by; empty when the input is an address of some kind. */
  query: string
}

/**
 * Whether a text is fit for a people search, which sends it to a server. Keys, seed
 * phrases, and URLs that may carry a token are not.
 */
export function isSearchableName(text: string) {
  const name = text.trim()
  return (
    name !== '' &&
    name.length <= 64 &&
    !/[/:?#&=]/.test(name) &&
    !/(?:nsec|ncryptsec)1/i.test(name) &&
    !/^[0-9a-f]{32,}$/i.test(name) &&
    name.split(/\s+/).length < 12
  )
}

/** Decodes the address of a list of people; null for anything else. */
export function parseListAddress(id: string): nip19.AddressPointer | null {
  try {
    const { type, data } = nip19.decode(id)
    if (type !== 'naddr') return null
    return data.kind === kinds.Contacts || PEOPLE_LIST_KINDS.includes(data.kind) ? data : null
  } catch {
    return null
  }
}

/** The address of the list of people someone follows. */
export function getFollowListAddress(pubkey: string) {
  return nip19.naddrEncode({ kind: kinds.Contacts, pubkey, identifier: '' })
}

/** Works out what a typed or pasted text refers to. Links containing an address work too. */
export function parseFeedSource(input: string): TFeedSource {
  const text = input.trim()
  const isRelayUrl = /^wss?:\/\//i.test(text)
  // Only at the start of a word: a link can have a "#" of its own.
  const hashtags = isRelayUrl
    ? []
    : normalizeHashtags(
        text.split(/[\s,;]+/).map((word) => word.match(/^#[\p{L}\p{N}\p{M}_]+/u)?.[0])
      )

  if (!isRelayUrl) {
    if (isValidPubkey(text)) return { hashtags, pubkeys: [text], query: '' }

    const ids = text.match(/\b(?:npub|nprofile|naddr)1[02-9ac-hj-np-z]+/g)
    if (ids) {
      const pubkeys = ids
        .filter((id) => !id.startsWith('naddr'))
        .map((id) => userIdToPubkey(id))
        .filter(isValidPubkey)
      return {
        hashtags,
        pubkeys: Array.from(new Set(pubkeys)),
        listId: ids.find((id) => parseListAddress(id)),
        query: ''
      }
    }
  }

  // "name@domain" is a person, and a trailing dot is still being typed.
  const looksLikeHost =
    /^[^\s@/]+\.[^\s@/.]+(?:[:/]\S*)?$/.test(text) || /^localhost[:/]/.test(text)
  const relayUrl =
    isWebsocketUrl(text) || (!isRelayUrl && looksLikeHost)
      ? normalizeUrl(text) || undefined
      : undefined
  return {
    hashtags,
    pubkeys: [],
    relayUrl,
    query: !relayUrl && isSearchableName(text) ? text : ''
  }
}

function normalizeHashtags(values: unknown[]) {
  const hashtags = values
    .filter((value) => typeof value === 'string')
    .map((value) => value.replace(/^#/, '').trim().toLowerCase())
    .filter((value) => value !== '')
  return Array.from(new Set(hashtags))
}

/** Keeps the usable parts of a stored filter; null when nothing is left to filter by. */
export function normalizeFeedFilter(value: unknown): TFeedFilter | null {
  const stored = (value ?? {}) as { [K in keyof TFeedFilter]?: unknown }
  const items = (list: unknown): unknown[] => (Array.isArray(list) ? list : [])
  const strings = (list: unknown) => items(list).filter((item) => typeof item === 'string')

  const lists = new Map<string, TFeedFilter['lists'][number]>()
  for (const item of items(stored.lists) as ({ id?: unknown; name?: unknown } | null)[]) {
    if (typeof item?.id !== 'string' || !parseListAddress(item.id)) continue
    const name = typeof item.name === 'string' && item.name ? item.name : undefined
    lists.set(item.id, name ? { id: item.id, name } : { id: item.id })
  }
  const filter: TFeedFilter = {
    hashtags: normalizeHashtags(items(stored.hashtags)),
    pubkeys: Array.from(new Set(strings(stored.pubkeys).filter(isValidPubkey))),
    lists: Array.from(lists.values()),
    relays: Array.from(
      new Set(strings(stored.relays).filter(isWebsocketUrl).map(normalizeUrl).filter(Boolean))
    )
  }
  return isEmptyFilter(filter) ? null : filter
}

export function isEmptyFilter({ hashtags, pubkeys, lists, relays }: TFeedFilter) {
  return !hashtags.length && !pubkeys.length && !lists.length && !relays.length
}

/** What a feed filters by, whichever type it is; empty for feeds that aren't a filter. */
export function getFeedFilter(feedInfo: TFeedInfo): TFeedFilter {
  const empty: TFeedFilter = { hashtags: [], pubkeys: [], lists: [], relays: [] }
  if (!feedInfo) return empty
  const { feedType, id, name, hashtag, pubkeys, filter } = feedInfo
  if (feedType === 'filter' && filter) return filter
  if (feedType === 'hashtag' && hashtag) return { ...empty, hashtags: [hashtag] }
  if (feedType === 'people' && pubkeys) return { ...empty, pubkeys }
  if (feedType === 'list' && id) return { ...empty, lists: [{ id, name }] }
  if (feedType === 'relay' && id) return { ...empty, relays: [id] }
  return empty
}

/** The simplest feed that shows a filter, so the same feed is always the same type. */
export function getFeedInfoFromFilter(filter: TFeedFilter): TFeedInfo {
  const { hashtags, pubkeys, lists, relays } = filter
  const groupCount = [hashtags, pubkeys, lists, relays].filter((group) => group.length).length
  if (groupCount === 0) return null
  if (groupCount === 1) {
    if (pubkeys.length) return { feedType: 'people', pubkeys }
    if (hashtags.length === 1) return { feedType: 'hashtag', hashtag: hashtags[0] }
    if (lists.length === 1) return { feedType: 'list', ...lists[0] }
    if (relays.length === 1) return { feedType: 'relay', id: relays[0] }
  }
  return { feedType: 'filter', filter }
}

export function isSameFeed(a: TFeedInfo, b: TFeedInfo) {
  return (
    a?.feedType === b?.feedType &&
    a?.id === b?.id &&
    a?.hashtag === b?.hashtag &&
    a?.pubkeys?.join() === b?.pubkeys?.join() &&
    JSON.stringify(a?.filter) === JSON.stringify(b?.filter)
  )
}
