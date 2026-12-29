// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools'
import MainNoteCard from './MainNoteCard'
import { NoteCardLoadingSkeleton } from './index'

const policy = vi.hoisted(() => ({ pictures: true }))

vi.mock('@/providers/ContentPolicyProvider', () => ({
  useContentPolicy: () => ({ autoLoadProfilePicture: policy.pictures })
}))
vi.mock('@/lib/link', () => ({
  toNote: (event: Event | string) => `/notes/${typeof event === 'string' ? event : event.id}`
}))
vi.mock('@/components/NavigableCard', () => ({
  default: ({ children, to, className }: { children?: unknown; to?: string; className?: string }) =>
    createElement('div', { 'data-to': to, className, 'data-navigable-card': '' }, children as never)
}))
vi.mock('../Note', () => ({
  default: ({ gutter, size, event }: { gutter?: boolean; size?: string; event: Event }) =>
    createElement(
      'div',
      { 'data-note': event.id, 'data-gutter': String(!!gutter), 'data-size': size ?? 'normal' },
      event.content
    )
}))
vi.mock('../StuffStats', () => ({
  default: ({ className }: { className?: string }) =>
    createElement('div', { 'data-stats': '', className }, 'stats')
}))
vi.mock('../Collapsible', () => ({
  default: ({ children }: { children?: unknown }) => children
}))
vi.mock('./PinnedButton', () => ({
  default: () => createElement('div', { 'data-pinned': '' }, 'pinned')
}))
vi.mock('./RepostDescription', () => ({
  default: ({ className, reposters }: { className?: string; reposters?: string[] }) =>
    reposters?.length
      ? createElement('div', { 'data-reposters': '', className }, reposters.join(','))
      : null
}))
vi.mock('@/hooks', () => ({ useZapReceiptValidation: () => true }))
vi.mock('@/providers/MuteListProvider', () => ({
  useMuteList: () => ({ mutePubkeySet: new Set() })
}))
vi.mock('@/providers/NostrProvider', () => ({ useNostr: () => ({ pubkey: null }) }))
vi.mock('@/lib/event', () => ({
  getEventAuthorPubkey: (event: Event) => event.pubkey,
  isMentioningMutedUsers: () => false,
  isNsfwEvent: () => false
}))

const event: Event = {
  id: 'd'.repeat(64),
  pubkey: 'e'.repeat(64),
  kind: 1,
  created_at: 1,
  tags: [],
  content: 'hello card',
  sig: ''
}

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  policy.pictures = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('renders a feed note as a card with the avatar gutter, stats and note path', async () => {
  await act(async () => root.render(createElement(MainNoteCard, { event })))
  const card = container.querySelector('[data-navigable-card]') as HTMLElement
  expect(card.getAttribute('data-to')).toBe(`/notes/${event.id}`)
  expect(card.className).toContain('bg-card')
  expect(card.className).toContain('rounded-lg')
  expect(container.querySelector('[data-note]')?.getAttribute('data-gutter')).toBe('true')
  expect(container.querySelector('[data-stats]')).not.toBeNull()
  expect(container.textContent).toContain('hello card')
  expect(container.firstElementChild?.className).toContain('px-(--card-inset)')
})

it('insets card text from the padding edge when profile pictures are hidden', async () => {
  policy.pictures = false
  await act(async () =>
    root.render(createElement(MainNoteCard, { event, pinned: true, reposters: ['f'.repeat(64)] }))
  )
  expect(container.querySelector('[data-pinned]')?.parentElement?.className).toContain('px-4')
  expect(container.querySelector('[data-stats]')?.className).toContain('px-4')
})

it('renders an embedded note without the feed card chrome or stats', async () => {
  await act(async () =>
    root.render(createElement(MainNoteCard, { event, embedded: true, originalNoteId: 'orig' }))
  )
  const card = container.querySelector('[data-navigable-card]') as HTMLElement
  expect(card.getAttribute('data-to')).toBe('/notes/orig')
  expect(card.className).not.toContain('bg-card')
  expect(container.querySelector('[data-note]')?.getAttribute('data-size')).toBe('small')
  expect(container.querySelector('[data-note]')?.getAttribute('data-gutter')).toBe('false')
  expect(container.querySelector('[data-stats]')).toBeNull()
})

it('matches the loading skeleton to the card layout', async () => {
  await act(async () => root.render(createElement(NoteCardLoadingSkeleton)))
  expect(container.firstElementChild?.className).toContain('px-(--card-inset)')
  expect(container.querySelector('.bg-card.rounded-lg')).not.toBeNull()
})
