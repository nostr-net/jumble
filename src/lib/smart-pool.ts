import { getEventHash, validateEvent, verifiedSymbol, type Event } from 'nostr-tools'
import { AbstractRelay, type AbstractRelayConstructorOptions } from 'nostr-tools/abstract-relay'
import { IRelay, IRelayPool } from '../types/relay-pool'
import { BoundedMap } from './bounded-map'
import { ManagedRelay } from './managed-relay'
import type { RelayObserver } from './relay-observation'
import { initializeNostrVerifier, verifyEvent } from './nostr-verifier'
import { observeRelayPoolLifecycle } from './relay-pool-lifecycle'
import { isInsecureUrl, isLocalNetworkUrl, normalizeUrl } from './url'

export type SmartPoolOptions = {
  observe?: RelayObserver
  allowInsecure?: boolean
  websocketImplementation?: AbstractRelayConstructorOptions['websocketImplementation']
  asyncVerifyEvent?: (event: Event) => Promise<boolean>
}

/**
 * Shares verification results across relays and subscriptions: an id verified
 * once is not verified again, and concurrent copies of the same event share
 * one in-flight verification.
 */
function createCachingAsyncVerifier(verify: (event: Event) => Promise<boolean>) {
  const verifiedIds = new BoundedMap<string, true>({ maxSize: 100_000 })
  const inFlight = new Map<string, Promise<boolean>>()
  return (event: Event): Promise<boolean> => {
    // The relay controls event.id, so before trusting any cached result the id
    // must be proven to bind this content. Hashing here is far cheaper than
    // the schnorr verification the worker performs.
    let authentic: boolean
    try {
      authentic =
        validateEvent(event) && typeof event.sig === 'string' && getEventHash(event) === event.id
    } catch {
      authentic = false
    }
    if (!authentic) return Promise.resolve(false)

    // Only a byte-identical (id, sig) pair may reuse a result.
    const key = `${event.id}:${event.sig}`
    if (verifiedIds.has(key)) {
      event[verifiedSymbol] = true
      return Promise.resolve(true)
    }
    let pending = inFlight.get(key)
    if (!pending) {
      pending = verify(event).then(
        (valid) => {
          inFlight.delete(key)
          if (valid) verifiedIds.set(key, true)
          return valid
        },
        () => {
          inFlight.delete(key)
          return false
        }
      )
      inFlight.set(key, pending)
    }
    return pending.then((valid) => {
      // Free later synchronous verifyEvent calls on every copy of the event,
      // not just the one the worker verified.
      if (valid) event[verifiedSymbol] = true
      return valid
    })
  }
}

/** Registry and lifecycle coordinator for per-URL ManagedRelay instances. */
export class SmartPool implements IRelayPool {
  trackRelays = true

  private observe?: RelayObserver
  private relays = new Map<string, ManagedRelay>()
  private seenOn = new BoundedMap<string, Set<IRelay>>({ maxSize: 100_000 })
  private healthCheckPromise?: Promise<void>
  private networkOnline = true
  private allowInsecure: boolean
  private trustedInsecureRelays = new Set<string>()
  private websocketImplementation?: AbstractRelayConstructorOptions['websocketImplementation']
  private asyncEventVerifier?: (event: Event) => Promise<boolean>

  constructor(options: SmartPoolOptions = {}) {
    this.observe = options.observe
    this.allowInsecure = options.allowInsecure ?? false
    this.websocketImplementation = options.websocketImplementation
    if (options.asyncVerifyEvent) {
      this.asyncEventVerifier = createCachingAsyncVerifier(options.asyncVerifyEvent)
    }
    void initializeNostrVerifier()
    observeRelayPoolLifecycle(this)
  }

  async ensureRelay(relayUrl: string): Promise<IRelay> {
    // Preserve ClientService's existing async contract. Connecting is lazy and
    // happens when the returned handle receives a publish/auth/subscribe call.
    return this.getRelay(relayUrl)
  }

  getRelay(relayUrl: string): IRelay {
    const url = normalizeUrl(relayUrl)
    let relay = this.relays.get(url)
    if (!relay) {
      const managedRelay = new ManagedRelay(
        url,
        () => this.createPhysicalRelay(url),
        () => this.assertConnectionAllowed(url),
        () => {
          // Do not let a pool that visits many relay URLs retain one wrapper
          // forever per URL. Seen-on entries remain independently bounded.
          if (this.relays.get(url) === managedRelay) this.relays.delete(url)
        },
        this.observe,
        this.asyncEventVerifier
      )
      managedRelay.setNetworkOnline(this.networkOnline)
      this.relays.set(url, managedRelay)
      relay = managedRelay
    }
    return relay
  }

  setAllowInsecure(allow: boolean) {
    this.allowInsecure = allow
  }

  // Also carries configured local wss:// relays and explicitly browsed feeds.
  setTrustedInsecureRelayUrls(urls: string[]) {
    this.trustedInsecureRelays = new Set(urls.map((url) => normalizeUrl(url)))
  }

  setNetworkOnline(online: boolean) {
    if (this.networkOnline === online) return
    this.networkOnline = online
    for (const relay of this.relays.values()) relay.setNetworkOnline(online)
  }

  checkRelays(): Promise<void> {
    // Online and visibility events often arrive together; they should share one
    // health check instead of starting overlapping passes.
    if (this.healthCheckPromise) return this.healthCheckPromise
    if (!this.networkOnline) return Promise.resolve()

    const check = Promise.allSettled(
      Array.from(this.relays.values(), (relay) => relay.checkHealth())
    ).then(() => undefined)
    this.healthCheckPromise = check.finally(() => {
      this.healthCheckPromise = undefined
    })
    return this.healthCheckPromise
  }

  close(urls: string[]) {
    for (const relayUrl of urls) {
      const url = normalizeUrl(relayUrl)
      const relay = this.relays.get(url)
      this.relays.delete(url)
      relay?.shutdown('relay closed by pool')
    }
  }

  getSeenRelays(eventId: string): IRelay[] {
    return Array.from(this.seenOn.get(eventId)?.values() ?? [])
  }

  trackEventSeen(eventId: string, relay: IRelay) {
    let set = this.seenOn.get(eventId)
    if (!set) {
      set = new Set()
      this.seenOn.set(eventId, set)
    }
    set.add(relay)
  }

  listConnectionStatus(): Map<string, boolean> {
    return new Map(
      Array.from(this.relays, ([url, relay]) => [url, relay] as const)
        .filter(([, relay]) => relay.connected)
        .map(([url]) => [url, true])
    )
  }

  private createPhysicalRelay(url: string): AbstractRelay {
    return new AbstractRelay(url, {
      // With async verification the pipeline verifies events off the main
      // thread, so AbstractRelay must not verify in its message handler.
      verifyEvent: this.asyncEventVerifier ? () => true : verifyEvent,
      websocketImplementation: this.websocketImplementation,
      enablePing: true,
      enableReconnect: false
    })
  }

  private assertConnectionAllowed(url: string) {
    if (this.trustedInsecureRelays.has(url)) return
    if (isLocalNetworkUrl(url)) {
      throw new Error(`Local relay connection blocked: ${url}`)
    }
    if (!this.allowInsecure && isInsecureUrl(url)) {
      throw new Error(`Insecure relay connection blocked: ${url}`)
    }
  }
}
