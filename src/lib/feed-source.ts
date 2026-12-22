import { ExtendedKind } from '@/constants'
import { TFeedInfo } from '@/types'
import { kinds, nip19 } from 'nostr-tools'
import { isValidPubkey, userIdToPubkey } from './pubkey'
import { isWebsocketUrl, normalizeUrl } from './url'

/** Curated lists of people. A follow list (kind 3) opens the same way. */
export const PEOPLE_LIST_KINDS: number[] = [kinds.Followsets, ExtendedKind.FOLLOW_PACK]

export type TFeedSource = {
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

  if (!isRelayUrl) {
    if (isValidPubkey(text)) return { pubkeys: [text], query: '' }

    const ids = text.match(/\b(?:npub|nprofile|naddr)1[02-9ac-hj-np-z]+/g)
    if (ids) {
      const pubkeys = ids
        .filter((id) => !id.startsWith('naddr'))
        .map((id) => userIdToPubkey(id))
        .filter(isValidPubkey)
      return {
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
  return { pubkeys: [], relayUrl, query: !relayUrl && isSearchableName(text) ? text : '' }
}

export function isSameFeed(a: TFeedInfo, b: TFeedInfo) {
  return (
    a?.feedType === b?.feedType &&
    a?.id === b?.id &&
    a?.hashtag === b?.hashtag &&
    a?.pubkeys?.join() === b?.pubkeys?.join()
  )
}
