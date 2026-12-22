import type { Event } from 'nostr-tools'
import { initializeNostrVerifier, verifyEvent } from './nostr-verifier'

// The worker owns its own nostr-wasm instance; verification falls back to the
// pure-JS implementation while it loads or if it fails, exactly like the
// main-thread verifier.
void initializeNostrVerifier()

export type TVerifyRequest = { id: number; event: Event }
export type TVerifyResult = { id: number; valid: boolean }

// A message that fails structured deserialization never reaches onmessage and
// would leave the batch unanswered. Throwing here surfaces it as the parent's
// error event so the client can fail over instead of stalling.
self.onmessageerror = () => {
  throw new Error('[verify-worker] message deserialization failed')
}

self.onmessage = ({ data }: MessageEvent<{ requests: TVerifyRequest[] }>) => {
  const results: TVerifyResult[] = data.requests.map(({ id, event }) => {
    let valid: boolean
    try {
      valid = verifyEvent(event)
    } catch {
      valid = false
    }
    return { id, valid }
  })
  self.postMessage({ results })
}
