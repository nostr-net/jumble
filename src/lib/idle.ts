/** Runs work the first screen doesn't need, once that screen is painted. */
export function runAfterFirstPaint(task: () => void) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(task, { timeout: 2000 })
      } else {
        globalThis.setTimeout(task, 0)
      }
    })
  })
}
