/** Programmatic scrolling ignores CSS motion preferences, so check them here. */
export function getScrollBehavior(preferred: ScrollBehavior = 'smooth'): ScrollBehavior {
  if (preferred !== 'smooth') return preferred
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
}
