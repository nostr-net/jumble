// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Event } from 'nostr-tools'
import Note from './index'

vi.mock('@/providers/ColumnLayoutProvider', () => ({ useNarrowLayout: () => false }))
vi.mock('@/lib/event', () => ({
  getEventAuthorPubkey: (event: Event) => event.pubkey,
  getEventFeedTimestamp: (event: Event) => event.created_at,
  getParentStuff: () => ({})
}))
vi.mock('../UserAvatar', () => ({
  default: () => createElement('div', { 'data-avatar': '' }, 'avatar')
}))
vi.mock('../Username', () => ({
  default: ({ userId }: { userId: string }) => createElement('span', null, userId.slice(0, 6))
}))
vi.mock('../NoteContent', () => ({
  default: ({ event }: { event: Event }) =>
    createElement('div', { 'data-content': '' }, event.content)
}))
vi.mock('../NoteOptions', () => ({ default: () => createElement('button', null, 'options') }))
vi.mock('../TranslateButton', () => ({ default: () => null }))
vi.mock('../FollowingBadge', () => ({ default: () => null }))
vi.mock('../MutedNoteBadge', () => ({ default: () => null }))
vi.mock('../OpBadge', () => ({ default: () => null }))
vi.mock('../TrustScoreBadge', () => ({ default: () => null }))
vi.mock('../ProtectedBadge', () => ({ default: () => null }))
vi.mock('../Nip05', () => ({ default: () => null }))
vi.mock('../FormattedTimestamp', () => ({
  FormattedTimestamp: () => createElement('time', null, 'now')
}))
vi.mock('../PowBadge', () => ({ default: () => null }))
vi.mock('../ClientTag', () => ({ default: () => null }))
vi.mock('../ParentNotePreview', () => ({ default: () => null }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const event: Event = {
  id: '1'.repeat(64),
  pubkey: '2'.repeat(64),
  kind: 1,
  created_at: 1,
  tags: [],
  content: 'gutter note',
  sig: ''
}

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('puts the avatar in the margin when the note uses a gutter', async () => {
  await act(async () => root.render(createElement(Note, { event, gutter: true })))
  const row = container.firstElementChild as HTMLElement
  expect(row.className).toContain('flex')
  expect(row.firstElementChild?.getAttribute('data-avatar')).toBe('')
  expect(row.textContent).toContain('gutter note')
  expect(container.querySelectorAll('[data-avatar]')).toHaveLength(1)
})

it('keeps the avatar in the header when the note has no gutter', async () => {
  await act(async () => root.render(createElement(Note, { event })))
  const header = container.querySelector('.flex.items-start') as HTMLElement
  expect(header.querySelector('[data-avatar]')).not.toBeNull()
  expect(container.firstElementChild?.className ?? '').not.toContain('gap-2.5')
})
