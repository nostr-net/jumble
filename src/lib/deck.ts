import { normalizeFeedFilter, parseListAddress } from '@/lib/feed-source'
import { isValidPubkey } from '@/lib/pubkey'
import { randomId } from '@/lib/utils'
import { TDeck, TDeckColumn, TDeckState, TFeedInfo } from '@/types'

// Persisted JSON: the field names are ours, their values are not to be trusted.
type TUntrusted<T> = { [K in keyof T]?: unknown }

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== ''
}

/** Returns null, which shows the feed picker, unless the feed can actually be opened. */
function normalizeFeedInfo(value: unknown): TFeedInfo {
  const { feedType, id, name, hashtag, pubkeys, filter } = (value ?? {}) as TUntrusted<
    NonNullable<TFeedInfo>
  >
  switch (feedType) {
    case 'following':
    case 'pinned':
      return { feedType }
    case 'relay':
    case 'relays':
      if (!isNonEmptyString(id)) return null
      return isNonEmptyString(name) ? { feedType, id, name } : { feedType, id }
    case 'hashtag':
      return isNonEmptyString(hashtag) ? { feedType, hashtag } : null
    case 'people': {
      const valid = Array.isArray(pubkeys)
        ? pubkeys.filter(
            (pubkey): pubkey is string => typeof pubkey === 'string' && isValidPubkey(pubkey)
          )
        : []
      return valid.length ? { feedType, pubkeys: Array.from(new Set(valid)) } : null
    }
    case 'list':
      if (!isNonEmptyString(id) || !parseListAddress(id)) return null
      return isNonEmptyString(name) ? { feedType, id, name } : { feedType, id }
    case 'filter': {
      const valid = normalizeFeedFilter(filter)
      return valid && { feedType, filter: valid }
    }
    default:
      return null
  }
}

/**
 * Restores a persisted deck state. Deck operations address decks and columns by id,
 * so missing or repeated ids are replaced: deck ids are unique per account and
 * column ids are unique across all of the account's decks.
 */
export function normalizeDeckState(value: unknown): TDeckState | undefined {
  const stored = (value ?? {}) as TUntrusted<TDeckState>
  if (!Array.isArray(stored.decks)) return undefined

  const usedIds = new Set<string>()
  const uniqueId = (id: unknown) => {
    const result = isNonEmptyString(id) && !usedIds.has(id) ? id : randomId()
    usedIds.add(result)
    return result
  }

  const storedDecks: (TUntrusted<TDeck> | null)[] = stored.decks
  const decks = storedDecks
    .filter((deck) => !!deck)
    .map((deck): TDeck => {
      const columns: (TUntrusted<TDeckColumn> | null)[] = Array.isArray(deck.columns)
        ? deck.columns
        : []
      return {
        id: uniqueId(deck.id),
        name: typeof deck.name === 'string' ? deck.name : '',
        columns: columns.map((column): TDeckColumn => ({
          id: uniqueId(column?.id),
          feedInfo: normalizeFeedInfo(column?.feedInfo)
        }))
      }
    })
  if (!decks.length) return undefined

  return {
    activeDeckId: decks.find((deck) => deck.id === stored.activeDeckId)?.id ?? decks[0].id,
    decks
  }
}
