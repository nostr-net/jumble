// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { expectSecondClick } from './second-click'

function pointer(
  type: string,
  init: MouseEventInit & { pointerType?: string; pointerId?: number } = {}
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init })
  Object.defineProperties(event, {
    pointerType: { value: init.pointerType ?? 'mouse' },
    pointerId: { value: init.pointerId ?? 1 }
  })
  return event
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

it('treats a nearby mouse click as a double click and swallows it', () => {
  const onSecondClick = vi.fn()
  expectSecondClick({ clientX: 40, clientY: 20 }, onSecondClick)

  window.dispatchEvent(pointer('pointerdown', { clientX: 42, clientY: 21 }))
  window.dispatchEvent(pointer('pointerup', { clientX: 42, clientY: 21 }))
  const click = pointer('click', { clientX: 42, clientY: 21 })
  window.dispatchEvent(click)

  expect(onSecondClick).toHaveBeenCalledOnce()
  expect(click.defaultPrevented).toBe(true)
})

it('ignores a second tap, a distant press, and a late press', () => {
  const onSecondClick = vi.fn()
  expectSecondClick({ clientX: 40, clientY: 20 }, onSecondClick)

  window.dispatchEvent(pointer('pointerdown', { clientX: 40, clientY: 20, pointerType: 'touch' }))
  window.dispatchEvent(pointer('click', { clientX: 40, clientY: 20 }))
  expect(onSecondClick).not.toHaveBeenCalled()

  expectSecondClick({ clientX: 40, clientY: 20 }, onSecondClick)
  window.dispatchEvent(pointer('pointerdown', { clientX: 80, clientY: 20 }))
  window.dispatchEvent(pointer('click', { clientX: 80, clientY: 20 }))
  expect(onSecondClick).not.toHaveBeenCalled()

  expectSecondClick({ clientX: 40, clientY: 20 }, onSecondClick)
  vi.advanceTimersByTime(401)
  window.dispatchEvent(pointer('pointerdown', { clientX: 40, clientY: 20 }))
  window.dispatchEvent(pointer('pointerup', { clientX: 40, clientY: 20 }))
  window.dispatchEvent(pointer('click', { clientX: 40, clientY: 20 }))
  expect(onSecondClick).not.toHaveBeenCalled()
})
