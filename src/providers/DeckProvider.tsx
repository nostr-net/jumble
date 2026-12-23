import { pickColumnHue } from '@/lib/deck'
import { randomId } from '@/lib/utils'
import storage from '@/services/local-storage.service'
import { TDeck, TDeckColumn, TDeckState, TFeedInfo } from '@/types'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useNostr } from './NostrProvider'

type TDeckContext = {
  decks: TDeck[]
  activeDeckId: string
  /** Columns of the active deck. */
  columns: TDeckColumn[]
  addDeck: (name: string) => void
  renameDeck: (id: string, name: string) => void
  /** The last remaining deck cannot be removed. */
  removeDeck: (id: string) => void
  switchDeck: (id: string) => void
  addColumn: (feedInfo?: TFeedInfo) => string
  removeColumn: (id: string) => void
  moveColumn: (fromIndex: number, toIndex: number) => void
  updateColumnFeed: (id: string, feedInfo: TFeedInfo) => void
}

const DeckContext = createContext<TDeckContext | undefined>(undefined)

export const useDeck = () => {
  const context = useContext(DeckContext)
  if (!context) {
    throw new Error('useDeck must be used within a DeckProvider')
  }
  return context
}

type TAccountDeckState = TDeckState & {
  pubkey: string | null
  /** Edited in this tab. Merely loaded state must not be written over newer data. */
  edited?: boolean
}

function loadDeckState(pubkey: string | null): TAccountDeckState {
  const stored = storage.getDeckState(pubkey)
  if (stored) return { ...stored, pubkey }
  const id = randomId()
  return { pubkey, activeDeckId: id, decks: [{ id, name: '', columns: [] }] }
}

/** Adopts another tab's edits while keeping the deck this tab is looking at. */
function mergeExternalDeckState(state: TAccountDeckState): TAccountDeckState {
  const stored = storage.getDeckState(state.pubkey)
  if (!stored || JSON.stringify(stored.decks) === JSON.stringify(state.decks)) return state
  const keepsActiveDeck = stored.decks.some((deck) => deck.id === state.activeDeckId)
  return {
    ...stored,
    pubkey: state.pubkey,
    activeDeckId: keepsActiveDeck ? state.activeDeckId : stored.activeDeckId
  }
}

function mapActiveDeck(
  state: TAccountDeckState,
  update: (columns: TDeckColumn[]) => TDeckColumn[]
): TAccountDeckState {
  return {
    ...state,
    decks: state.decks.map((deck) =>
      deck.id === state.activeDeckId ? { ...deck, columns: update(deck.columns) } : deck
    )
  }
}

export function DeckProvider({ children }: { children: React.ReactNode }) {
  const { pubkey } = useNostr()
  const [state, setLoadedState] = useState(() => loadDeckState(pubkey))

  // Switch decks while rendering, before any child does: a column of the previous
  // account must never run its requests or read markers as the new one.
  if (state.pubkey !== pubkey) {
    setLoadedState(loadDeckState(pubkey))
  }

  const setState = useCallback((update: (prev: TAccountDeckState) => TAccountDeckState) => {
    setLoadedState((prev) => {
      const next = update(prev)
      return next === prev ? prev : { ...next, edited: true }
    })
  }, [])

  useEffect(() => {
    if (state.edited) {
      storage.setDeckState({ activeDeckId: state.activeDeckId, decks: state.decks }, state.pubkey)
    }
  }, [state])

  useEffect(() => storage.onDeckStateChange(() => setLoadedState(mergeExternalDeckState)), [])

  const addDeck = useCallback((name: string) => {
    const id = randomId()
    setState((prev) => ({
      ...prev,
      activeDeckId: id,
      decks: [...prev.decks, { id, name, columns: [] }]
    }))
  }, [])

  const renameDeck = useCallback((id: string, name: string) => {
    setState((prev) => ({
      ...prev,
      decks: prev.decks.map((deck) => (deck.id === id ? { ...deck, name } : deck))
    }))
  }, [])

  const removeDeck = useCallback((id: string) => {
    setState((prev) => {
      const index = prev.decks.findIndex((deck) => deck.id === id)
      if (index === -1 || prev.decks.length === 1) return prev
      const decks = prev.decks.filter((deck) => deck.id !== id)
      return {
        ...prev,
        decks,
        activeDeckId:
          prev.activeDeckId === id ? decks[Math.max(index - 1, 0)].id : prev.activeDeckId
      }
    })
  }, [])

  const switchDeck = useCallback((id: string) => {
    setState((prev) =>
      prev.decks.some((deck) => deck.id === id) ? { ...prev, activeDeckId: id } : prev
    )
  }, [])

  const addColumn = useCallback((feedInfo?: TFeedInfo) => {
    const id = randomId()
    setState((prev) =>
      mapActiveDeck(prev, (columns) => [
        ...columns,
        { id, feedInfo: feedInfo ?? null, hue: pickColumnHue(columns) }
      ])
    )
    return id
  }, [])

  const removeColumn = useCallback((id: string) => {
    setState((prev) =>
      mapActiveDeck(prev, (columns) => columns.filter((column) => column.id !== id))
    )
  }, [])

  const moveColumn = useCallback((fromIndex: number, toIndex: number) => {
    setState((prev) =>
      mapActiveDeck(prev, (columns) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= columns.length ||
          toIndex >= columns.length
        ) {
          return columns
        }
        const next = [...columns]
        const [moved] = next.splice(fromIndex, 1)
        next.splice(toIndex, 0, moved)
        return next
      })
    )
  }, [])

  // A relay-set column can finish switching after its deck was left, so look the
  // column up in every deck instead of only the active one.
  const updateColumnFeed = useCallback((id: string, feedInfo: TFeedInfo) => {
    setState((prev) => ({
      ...prev,
      decks: prev.decks.map((deck) =>
        deck.columns.some((column) => column.id === id)
          ? {
              ...deck,
              columns: deck.columns.map((column) =>
                column.id === id ? { ...column, feedInfo } : column
              )
            }
          : deck
      )
    }))
  }, [])

  const { decks, activeDeckId } = state
  const value = useMemo(
    () => ({
      decks,
      activeDeckId,
      columns: decks.find((deck) => deck.id === activeDeckId)?.columns ?? [],
      addDeck,
      renameDeck,
      removeDeck,
      switchDeck,
      addColumn,
      removeColumn,
      moveColumn,
      updateColumnFeed
    }),
    [
      decks,
      activeDeckId,
      addDeck,
      renameDeck,
      removeDeck,
      switchDeck,
      addColumn,
      removeColumn,
      moveColumn,
      updateColumnFeed
    ]
  )

  return <DeckContext.Provider value={value}>{children}</DeckContext.Provider>
}
