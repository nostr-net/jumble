import type { Filter, Event as NEvent } from 'nostr-tools'
import type { TElectronBridge, TSubBatchItem } from '../../electron/shared/ipc-types'
import type {
  IRelay,
  IRelayPool,
  TSignAuthEvent,
  TSubCloser,
  TSubHandlers
} from '@/types/relay-pool'
import { getElectronBridge } from './platform'
import relayObservations from '@/services/relay-observation.service'
import { normalizeUrl } from './url'
import { BoundedMap } from './bounded-map'
import { observeRelayPoolLifecycle } from './relay-pool-lifecycle'

// The main process deduplicates event bodies per group. One group mirrors one
// logical renderer subscription, whose relays all share the same
// alreadyHaveEvent closure — its identity is the scope key.
const subGroupIds = new WeakMap<(id: string) => boolean, string>()

function groupIdForScope(scope: (id: string) => boolean): string {
  let id = subGroupIds.get(scope)
  if (!id) {
    id = crypto.randomUUID()
    subGroupIds.set(scope, id)
  }
  return id
}

/** Renderer-side relay handle; the actual ManagedRelay lives in the main process. */
export class ElectronRelay implements IRelay {
  publishTimeout = 10_000

  constructor(
    readonly url: string,
    private readonly bridge: TElectronBridge,
    private readonly listeners: Map<string, TSubHandlers>,
    private readonly publishStarts: Map<string, (at: number) => void>,
    private readonly authSigners: Map<string, TSignAuthEvent>
  ) {}

  async publish(event: NEvent, onstart?: (at: number) => void): Promise<void> {
    const operationId = crypto.randomUUID()
    if (onstart) this.publishStarts.set(operationId, onstart)
    try {
      await this.bridge.relay.publish(this.url, event, this.publishTimeout, operationId)
    } catch (error) {
      // Electron wraps invoke failures; preserve the relay reason for AUTH retry.
      if (error instanceof Error) {
        throw new Error(
          error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''),
          { cause: error }
        )
      }
      throw error
    } finally {
      this.publishStarts.delete(operationId)
    }
  }

  async auth(signFn: TSignAuthEvent): Promise<void> {
    // The main process asks for the signature with an auth-request message, which the
    // pool answers with this function: it knows which account may sign in here.
    const operationId = crypto.randomUUID()
    this.authSigners.set(operationId, signFn)
    try {
      await this.bridge.relay.auth(this.url, operationId)
    } finally {
      this.authSigners.delete(operationId)
    }
  }

  subscribe(filters: Filter[], handlers: TSubHandlers): TSubCloser {
    const subId = crypto.randomUUID()
    const groupId = handlers.alreadyHaveEvent
      ? groupIdForScope(handlers.alreadyHaveEvent)
      : undefined
    this.listeners.set(subId, handlers)
    // Fire and forget — errors surface via onclose
    this.bridge.relay.subscribe(subId, this.url, filters, groupId).catch((err) => {
      const reason = err instanceof Error ? err.message : String(err)
      handlers.onclose?.(reason)
      this.listeners.delete(subId)
    })
    return {
      close: () => {
        this.listeners.delete(subId)
        this.bridge.relay.closeSub(subId).catch(() => {
          // ignore
        })
      },
      drain: () => {
        this.bridge.relay.drainSub(subId).catch(() => handlers.ondrained?.())
      }
    }
  }
}

export class ElectronPool implements IRelayPool {
  trackRelays = true

  private seenOn = new BoundedMap<string, Set<IRelay>>({ maxSize: 100_000 })
  private relays = new BoundedMap<string, ElectronRelay>({ maxSize: 1_000 })
  private listeners = new Map<string, TSubHandlers>()
  private publishStarts = new Map<string, (at: number) => void>()
  private authSigners = new Map<string, TSignAuthEvent>()
  private bridge: TElectronBridge

  constructor() {
    const bridge = getElectronBridge()
    if (!bridge) {
      throw new Error('Electron bridge is not available')
    }

    this.bridge = bridge

    bridge.relay.onObservation((observation) => {
      switch (observation.type) {
        case 'connection':
          relayObservations.record(observation)
          break
        case 'request-start':
          this.listeners.get(observation.subId)?.onrequest?.(observation.at)
          break
        case 'read-data':
          this.listeners.get(observation.subId)?.ondata?.(observation.at)
          break
        case 'read-timeout':
          this.listeners.get(observation.subId)?.ontimeout?.()
          break
        case 'publish-start':
          this.publishStarts.get(observation.operationId)?.(observation.at)
          break
      }
    })

    bridge.relay.onSubBatch((items) => {
      for (const item of items) {
        // Items of unrelated subscriptions share a batch, so one throwing
        // handler must not swallow the rest.
        try {
          this.dispatchSubItem(item)
        } catch (error) {
          console.error('[electron-pool] subscription handler failed:', error)
        }
      }
    })

    bridge.relay.onAuthRequest(async ({ requestId, operationId, authEvent }) => {
      const signer = this.authSigners.get(operationId)
      if (!signer) {
        bridge.relay.sendAuthResponse({ requestId, error: 'not logged in' })
        return
      }
      try {
        const signed = await signer(authEvent)
        bridge.relay.sendAuthResponse({ requestId, signedEvent: signed })
      } catch (err) {
        bridge.relay.sendAuthResponse({
          requestId,
          error: err instanceof Error ? err.message : String(err)
        })
      }
    })

    observeRelayPoolLifecycle(this)
  }

  async ensureRelay(url: string): Promise<IRelay> {
    return this.getOrCreateRelay(url)
  }

  getRelay(url: string): IRelay {
    return this.getOrCreateRelay(url)
  }

  async checkRelays(): Promise<void> {
    await this.bridge.relay.checkRelays()
  }

  setNetworkOnline(online: boolean): Promise<void> {
    return this.bridge.relay.setNetworkOnline(online)
  }

  close(urls: string[]) {
    this.bridge.relay.close(urls).catch(() => {
      // ignore
    })
  }

  setAllowInsecure(allow: boolean) {
    this.bridge.relay.setAllowInsecure(allow).catch(() => {
      // ignore
    })
  }

  setTrustedInsecureRelayUrls(urls: string[]) {
    this.bridge.relay.setTrustedInsecureRelayUrls(urls).catch(() => {
      // ignore
    })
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

  private dispatchSubItem(item: TSubBatchItem) {
    switch (item.type) {
      case 'event': {
        const handlers = this.listeners.get(item.subId)
        if (!handlers) break
        handlers.receivedEvent?.(this.getOrCreateRelay(item.relayUrl), item.event.id)
        if (handlers.alreadyHaveEvent?.(item.event.id)) break
        handlers.onevent?.(item.event)
        break
      }
      case 'seen': {
        const handlers = this.listeners.get(item.subId)
        if (!handlers) break
        // Same bookkeeping as a body-carrying duplicate: the relay is
        // recorded as having seen the event and the shared dedupe scope
        // is consulted, but there is nothing new to deliver.
        handlers.receivedEvent?.(this.getOrCreateRelay(item.relayUrl), item.eventId)
        handlers.alreadyHaveEvent?.(item.eventId)
        break
      }
      case 'eose':
        this.listeners.get(item.subId)?.oneose?.(item.complete, item.at)
        break
      case 'close': {
        const handlers = this.listeners.get(item.subId)
        this.listeners.delete(item.subId)
        handlers?.onclose?.(item.reason, item.at)
        break
      }
      case 'drained':
        this.listeners.get(item.subId)?.ondrained?.()
        break
    }
  }

  private getOrCreateRelay(url: string): ElectronRelay {
    url = normalizeUrl(url)
    let r = this.relays.get(url)
    if (!r) {
      r = new ElectronRelay(url, this.bridge, this.listeners, this.publishStarts, this.authSigners)
      this.relays.set(url, r)
    }
    return r
  }
}
