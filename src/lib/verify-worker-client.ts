import type { Event } from 'nostr-tools'
import { verifyEvent } from './nostr-verifier'
import type { TVerifyResult } from './verify.worker'

const MAX_BATCH_SIZE = 128
const WATCHDOG_MS = 5_000

type TPendingEntry = {
  event: Event
  resolve: (valid: boolean) => void
}

function verifyEventSync(event: Event): boolean {
  try {
    return verifyEvent(event)
  } catch {
    return false
  }
}

/**
 * Creates an asynchronous event verifier backed by a module worker. Returns
 * `undefined` where workers are unavailable (Node, tests). If the worker
 * errors or fails to start, the verifier permanently falls back to the
 * synchronous main-thread verifier so events keep flowing.
 */
export function createWorkerEventVerifier(): ((event: Event) => Promise<boolean>) | undefined {
  if (typeof Worker === 'undefined') return undefined

  let worker: Worker | undefined
  try {
    worker = new Worker(new URL('./verify.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return undefined
  }

  let nextId = 0
  let batch: { id: number; event: Event }[] = []
  let flushScheduled = false
  const pending = new Map<number, TPendingEntry>()
  let failed = false

  // A MessageChannel macrotask is not throttled in hidden tabs, unlike a
  // zero-delay timer which clamps to about one second there.
  const flushChannel = new MessageChannel()

  const failOverToSync = () => {
    if (failed) return
    failed = true
    batch = []
    worker?.terminate()
    worker = undefined
    // Resolve every outstanding request synchronously; neither the batch nor
    // in-flight worker requests may be dropped or feeds would stall.
    const entries = Array.from(pending.values())
    pending.clear()
    for (const { event, resolve } of entries) resolve(verifyEventSync(event))
  }

  const resolveBatchSynchronously = (ids: number[]) => {
    for (const id of ids) {
      const entry = pending.get(id)
      if (!entry) continue
      pending.delete(id)
      entry.resolve(verifyEventSync(entry.event))
    }
  }

  const flush = () => {
    if (!worker || batch.length === 0) return
    // Only the canonical event fields are posted: relay-controlled extra
    // fields may be uncloneable (deeply nested), and the worker needs nothing
    // else. Shape and hash were already validated before this point.
    const requests = batch.map(({ id, event }) => ({
      id,
      event: {
        id: event.id,
        pubkey: event.pubkey,
        created_at: event.created_at,
        kind: event.kind,
        tags: event.tags,
        content: event.content,
        sig: event.sig
      }
    }))
    batch = []
    try {
      worker.postMessage({ requests })
    } catch {
      // An uncloneable batch must not disable the worker for the session.
      resolveBatchSynchronously(requests.map((request) => request.id))
      return
    }
    // A batch that is never answered (stalled worker load, worker-side
    // deserialization failure) must not stall the subscription queues and the
    // in-flight entries depending on these promises.
    const ids = requests.map((request) => request.id)
    setTimeout(() => {
      if (ids.some((id) => pending.has(id))) failOverToSync()
    }, WATCHDOG_MS)
  }

  flushChannel.port1.onmessage = () => {
    flushScheduled = false
    flush()
  }

  worker.onerror = () => failOverToSync()
  worker.onmessageerror = () => failOverToSync()
  worker.onmessage = ({ data }: MessageEvent<{ results: TVerifyResult[] }>) => {
    for (const { id, valid } of data.results) {
      const entry = pending.get(id)
      if (!entry) continue
      pending.delete(id)
      entry.resolve(valid)
    }
  }

  return (event: Event): Promise<boolean> => {
    if (failed) return Promise.resolve(verifyEventSync(event))
    // The resolver is stored by request id and settled by the worker's reply
    // (or the failover), so the promise needs the executor form.
    return new Promise<boolean>((resolve) => {
      const id = nextId++
      pending.set(id, { event, resolve })
      batch.push({ id, event })
      if (batch.length >= MAX_BATCH_SIZE) {
        flush()
      } else if (!flushScheduled) {
        flushScheduled = true
        flushChannel.port2.postMessage(null)
      }
    })
  }
}
