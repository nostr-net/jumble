import { useSyncExternalStore } from 'react'

const INTERVAL_MS = 60_000

let tick = 0
let timer: number | null = null
const listeners = new Set<() => void>()

function fire() {
  tick += 1
  listeners.forEach((listener) => listener())
}

function handleVisibilityChange() {
  if (!document.hidden) fire()
}

function start() {
  timer = window.setInterval(() => {
    if (!document.hidden) fire()
  }, INTERVAL_MS)
  document.addEventListener('visibilitychange', handleVisibilityChange)
}

function stop() {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (timer === null) start()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stop()
  }
}

const noopSubscribe = () => () => {}

/**
 * Shared once-per-minute ticker (one interval for the whole app, paused while the tab is
 * hidden). Pass `active = false` for content that never changes per minute (e.g. absolute
 * dates): it then never subscribes and never re-renders on ticks.
 */
export function useMinuteTick(active = true): number {
  return useSyncExternalStore(active ? subscribe : noopSubscribe, active ? () => tick : () => 0)
}
