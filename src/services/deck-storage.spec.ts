// @vitest-environment jsdom

import { StorageKey } from '@/constants'
import { expect, it } from 'vitest'
import storage from './local-storage.service'

const deck = (id: string) => ({ activeDeckId: id, decks: [{ id, name: id, columns: [] }] })

it("keeps another account's decks written by another tab", () => {
  storage.setDeckState(deck('alice-1'), 'alice')
  // Another tab edits Bob's decks after this one loaded.
  window.localStorage.setItem(
    StorageKey.DECK_STATE_MAP,
    JSON.stringify({ alice: deck('alice-1'), bob: deck('bob-2') })
  )
  storage.setDeckState(deck('alice-2'), 'alice')
  expect(storage.getDeckState('bob')).toEqual(deck('bob-2'))
  expect(storage.getDeckState('alice')).toEqual(deck('alice-2'))
})
