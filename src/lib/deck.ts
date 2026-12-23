import { normalizeFeedFilter, parseListAddress } from '@/lib/feed-source'
import { isValidPubkey } from '@/lib/pubkey'
import { randomId } from '@/lib/utils'
import { TDeck, TDeckColumn, TDeckState, TFeedInfo } from '@/types'

/** Hues that tell deck columns apart. The accent colour, violet by default, is the main column's. */
export const COLUMN_HUES = [168, 18, 212, 330, 90, 45]

/** The hue used by the fewest of the given columns, so new columns stand out. */
export function pickColumnHue(columns: { hue?: number }[]) {
  const uses = COLUMN_HUES.map((hue) => columns.filter((column) => column.hue === hue).length)
  return COLUMN_HUES[uses.indexOf(Math.min(...uses))]
}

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
      const normalized: TDeckColumn[] = []
      for (const column of columns) {
        const hue = COLUMN_HUES.find((hue) => hue === column?.hue)
        normalized.push({
          id: uniqueId(column?.id),
          feedInfo: normalizeFeedInfo(column?.feedInfo),
          // Columns saved before they had colours get them in order.
          hue: hue ?? pickColumnHue(normalized)
        })
      }
      return {
        id: uniqueId(deck.id),
        name: typeof deck.name === 'string' ? deck.name : '',
        columns: normalized
      }
    })
  if (!decks.length) return undefined

  return {
    activeDeckId: decks.find((deck) => deck.id === stored.activeDeckId)?.id ?? decks[0].id,
    decks
  }
}
