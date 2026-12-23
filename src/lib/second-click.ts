const MAX_DELAY_MS = 400
const MAX_DISTANCE_PX = 8
// The click follows the release at once, unless the pointer was dragged away.
const CLICK_AFTER_RELEASE_MS = 50

/**
 * Turns a click that was already acted upon into a double click when another one follows
 * at the same place. The first click may have put something else under the pointer, so
 * the second one is kept from reaching it. Mouse only: a second tap is a normal tap.
 */
export function expectSecondClick(
  { clientX, clientY }: { clientX: number; clientY: number },
  onSecondClick: () => void
) {
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  const stop = () => {
    clearTimeout(timer)
    controller.abort()
  }
  let timer = setTimeout(stop, MAX_DELAY_MS)
  let isPressed = false

  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const swallowIfPressed = (event: Event) => {
    if (isPressed) swallow(event)
  }

  window.addEventListener(
    'pointerdown',
    (event) => {
      const distance = Math.hypot(event.clientX - clientX, event.clientY - clientY)
      if (event.pointerType !== 'mouse' || event.button !== 0 || distance > MAX_DISTANCE_PX) {
        stop()
        return
      }
      clearTimeout(timer)
      isPressed = true
      swallow(event)
    },
    options
  )
  // Pressing would select the word under the pointer.
  window.addEventListener('mousedown', swallowIfPressed, options)
  window.addEventListener('mouseup', swallowIfPressed, options)
  window.addEventListener(
    'pointerup',
    (event) => {
      if (!isPressed) return
      swallow(event)
      timer = setTimeout(stop, CLICK_AFTER_RELEASE_MS)
    },
    options
  )
  window.addEventListener('pointercancel', stop, options)
  window.addEventListener(
    'click',
    (event) => {
      if (!isPressed) return
      swallow(event)
      stop()
      onSecondClick()
    },
    options
  )
}
