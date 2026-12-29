// @vitest-environment jsdom

import { fullscreenNoteAtom } from '@/components/FullscreenNote/state'
import modalManager from '@/services/modal-manager.service'
import { createStore, Provider } from 'jotai'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FullscreenNote from './index'
import FullscreenButton from './FullscreenButton'
import { FullscreenContext } from './state'

const page = vi.hoisted(() => ({ pop: vi.fn(), currentIndex: 0 }))

vi.mock('@/PageManager', () => ({
  useSecondaryPage: () => page,
  ColumnStackHost: ({ initialUrl, children }: { initialUrl?: string; children?: unknown }) =>
    createElement('div', { 'data-fullscreen-path': initialUrl }, children as never)
}))
vi.mock('@/providers/ColumnLayoutProvider', () => ({
  ColumnLayoutProvider: ({ children }: { children?: unknown }) => children
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('react-remove-scroll-bar', () => ({ RemoveScrollBar: () => null }))

let root: Root
let container: HTMLDivElement
let store: ReturnType<typeof createStore>

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  page.pop.mockReset()
  page.currentIndex = 0
  store = createStore()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.body.querySelectorAll('[role="dialog"]').forEach((node) => node.remove())
})

async function render(node: ReturnType<typeof createElement>) {
  await act(async () => root.render(createElement(Provider, { store }, node)))
}

it('opens a full-screen dialog for the note path and closes on Escape', async () => {
  store.set(fullscreenNoteAtom, '/notes/abc')
  await render(createElement(FullscreenNote))
  const dialog = document.body.querySelector('[role="dialog"]')
  expect(dialog).not.toBeNull()
  expect(dialog?.getAttribute('aria-modal')).toBe('true')
  expect(dialog?.getAttribute('aria-label')).toBe('Note')
  expect(
    document.body.querySelector('[data-fullscreen-path]')?.getAttribute('data-fullscreen-path')
  ).toBe('/notes/abc')

  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
  expect(store.get(fullscreenNoteAtom)).toBeNull()
})

it('lets a nested page go back before Escape leaves full screen', async () => {
  store.set(fullscreenNoteAtom, '/notes/abc')
  page.currentIndex = 1
  await render(createElement(FullscreenNote))
  expect(modalManager.isTop).toBeTypeOf('function')
  await act(async () => {
    modalManager.pop()
  })
  expect(page.pop).toHaveBeenCalledOnce()
  expect(store.get(fullscreenNoteAtom)).toBe('/notes/abc')
})

it('opens and leaves full screen from the title-bar button', async () => {
  await render(createElement(FullscreenButton, { path: '/notes/abc' }))
  const open = container.querySelector('button')!
  expect(open.getAttribute('aria-label')).toBe('Full screen')
  await act(async () => open.click())
  expect(store.get(fullscreenNoteAtom)).toBe('/notes/abc')

  await render(
    createElement(
      FullscreenContext.Provider,
      { value: true },
      createElement(FullscreenButton, { path: '/notes/abc' })
    )
  )
  const close = container.querySelector('button')!
  expect(close.getAttribute('aria-label')).toBe('Exit full screen')
  await act(async () => close.click())
  expect(store.get(fullscreenNoteAtom)).toBeNull()
})
