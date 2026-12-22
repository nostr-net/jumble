import { app, type BrowserWindow } from 'electron'
import type { Event as NEvent, EventTemplate, Filter, VerifiedEvent } from 'nostr-tools'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { SmartPool, type SmartPoolOptions } from '../../src/lib/smart-pool'
import {
  IPC_CHANNELS,
  TRelayTransportObservation,
  TAuthRequestPayload,
  TAuthResponsePayload,
  TSubBatchItem
} from '../shared/ipc-types.js'

type SubCloser = { close: () => void; drain?: () => void }

const DEFAULT_PUBLISH_TIMEOUT = 10_000
const SUB_BATCH_FLUSH_MS = 16
const SUB_BATCH_MAX_ITEMS = 256
const USER_AGENT = `Jumble/${app.getVersion()} (Desktop; Electron)`

class ElectronWebSocket extends WebSocket {
  constructor(address: string | URL, protocols?: string | string[]) {
    super(address, protocols, {
      headers: {
        'User-Agent': USER_AGENT
      }
    })

    // nostr-tools clears onerror immediately after closing a connecting socket,
    // but ws emits that error asynchronously. Keep a listener so it does not
    // become an uncaught exception in the Electron main process.
    this.on('error', () => {})
  }
}

export class RelayManager {
  // ws implements the WebSocket surface nostr-tools uses, but its Node types
  // intentionally do not include the browser-only EventTarget methods.
  private pool = new SmartPool({
    observe: (observation) => this.sendToRenderer(IPC_CHANNELS.observation, observation),
    websocketImplementation:
      ElectronWebSocket as unknown as SmartPoolOptions['websocketImplementation']
  })
  private subs = new Map<string, { closer: SubCloser; groupKey: string }>()
  // Known event ids per dedupe group. A group mirrors one logical renderer
  // subscription: all its per-relay subscriptions share the key, so an event
  // body crosses IPC once no matter how many relays deliver it.
  private subGroups = new Map<string, { known: Set<string>; refs: number }>()
  private subQueue: TSubBatchItem[] = []
  private subFlushTimer: ReturnType<typeof setTimeout> | null = null
  private pendingAuthRequests = new Map<
    string,
    { resolve: (evt: VerifiedEvent) => void; reject: (err: Error) => void }
  >()
  private window: BrowserWindow | null = null

  attachWindow(win: BrowserWindow) {
    this.window = win
  }

  setAllowInsecure(allow: boolean) {
    this.pool.setAllowInsecure(allow)
  }

  setTrustedInsecureRelayUrls(urls: string[]) {
    this.pool.setTrustedInsecureRelayUrls(urls)
  }

  async checkRelays() {
    await this.pool.checkRelays()
  }

  setNetworkOnline(online: boolean) {
    this.pool.setNetworkOnline(online)
  }

  async publish(
    url: string,
    event: NEvent,
    timeoutMs: number = DEFAULT_PUBLISH_TIMEOUT,
    operationId?: string
  ) {
    const relay = this.pool.getRelay(url)
    relay.publishTimeout = timeoutMs
    await relay.publish(event, (at) => {
      if (operationId)
        this.sendToRenderer<TRelayTransportObservation>(IPC_CHANNELS.observation, {
          type: 'publish-start',
          operationId,
          at
        })
    })
  }

  subscribe(subId: string, url: string, filters: Filter[], groupId?: string) {
    if (this.subs.has(subId)) return
    // Throws for malformed or disallowed relay URLs, before any state is touched.
    const relay = this.pool.getRelay(url)
    // Without a renderer-supplied group, dedupe stays scoped to this
    // subscription, matching the renderer's missing alreadyHaveEvent hook.
    const groupKey = groupId ?? `sub:${subId}`
    let group = this.subGroups.get(groupKey)
    if (!group) {
      group = { known: new Set<string>(), refs: 0 }
      this.subGroups.set(groupKey, group)
    }
    const known = group.known
    // Relays replay stored events after a reconnect; one report per event is enough.
    const reported = new Set<string>()
    let firstData = false
    const sub = relay.subscribe(filters, {
      ondata: (at = Date.now()) => {
        if (firstData) return
        firstData = true
        this.sendToRenderer<TRelayTransportObservation>(IPC_CHANNELS.observation, {
          type: 'read-data',
          subId,
          at
        })
      },
      onrequest: (at) =>
        this.sendToRenderer<TRelayTransportObservation>(IPC_CHANNELS.observation, {
          type: 'request-start',
          subId,
          at
        }),
      ontimeout: () =>
        this.sendToRenderer<TRelayTransportObservation>(IPC_CHANNELS.observation, {
          type: 'read-timeout',
          subId
        }),
      onevent: (evt: NEvent) => {
        if (reported.has(evt.id)) return
        reported.add(evt.id)
        if (known.has(evt.id)) {
          this.enqueueSubItem({ type: 'seen', subId, eventId: evt.id, relayUrl: url })
          return
        }
        known.add(evt.id)
        this.enqueueSubItem({ type: 'event', subId, event: evt, relayUrl: url })
      },
      // Lifecycle items race renderer deadlines and the socket's auth handoff,
      // so they leave with the queue right away instead of waiting for the timer.
      oneose: (complete, at) => {
        firstData = true
        this.enqueueSubItem({ type: 'eose', subId, complete, at })
        this.flushSubQueue()
      },
      onclose: (reason: string, at) => {
        this.enqueueSubItem({ type: 'close', subId, reason, at })
        this.flushSubQueue()
        this.releaseSub(subId)
      },
      ondrained: () => this.answerDrain(subId),
      eoseTimeout: 10_000
    })
    // Refcount only live subscriptions: releaseSub runs when one leaves.
    group.refs++
    this.subs.set(subId, { closer: sub, groupKey })
  }

  closeSub(subId: string) {
    this.discardQueuedItems(subId)
    const entry = this.subs.get(subId)
    if (!entry) return
    try {
      entry.closer.close()
    } catch {
      // ignore
    }
    this.releaseSub(subId)
  }

  drainSub(subId: string) {
    const entry = this.subs.get(subId)
    if (entry?.closer.drain) entry.closer.drain()
    else this.answerDrain(subId)
  }

  async auth(url: string, operationId: string) {
    const relay = this.pool.getRelay(url)
    await relay.auth((authEvt: EventTemplate) =>
      this.requestSignatureFromRenderer(url, operationId, authEvt)
    )
  }

  close(urls?: string[]) {
    if (urls && urls.length > 0) {
      this.pool.close(urls)
    }
  }

  handleAuthResponse(payload: TAuthResponsePayload) {
    const pending = this.pendingAuthRequests.get(payload.requestId)
    if (!pending) return
    this.pendingAuthRequests.delete(payload.requestId)
    if (payload.error || !payload.signedEvent) {
      pending.reject(new Error(payload.error || 'auth sign failed'))
    } else {
      pending.resolve(payload.signedEvent)
    }
  }

  shutdown() {
    if (this.subFlushTimer) {
      clearTimeout(this.subFlushTimer)
      this.subFlushTimer = null
    }
    this.subQueue = []
    this.subs.forEach((s) => {
      try {
        s.closer.close()
      } catch {
        // ignore
      }
    })
    this.subs.clear()
    this.subGroups.clear()
    this.pendingAuthRequests.forEach((p) => p.reject(new Error('shutdown')))
    this.pendingAuthRequests.clear()
  }

  private releaseSub(subId: string) {
    const entry = this.subs.get(subId)
    if (!entry) return
    this.subs.delete(subId)
    const group = this.subGroups.get(entry.groupKey)
    if (!group) return
    group.refs--
    if (group.refs <= 0) this.subGroups.delete(entry.groupKey)
  }

  private answerDrain(subId: string) {
    this.enqueueSubItem({ type: 'drained', subId })
    this.flushSubQueue()
  }

  /**
   * The renderer drops its listener before asking for the close, so queued items
   * for this subscription can never be observed anymore. Other group members may
   * still rely on an event body among them: they only queued a `seen` record.
   */
  private discardQueuedItems(subId: string) {
    if (!this.subQueue.length) return
    const orphans = new Map<string, NEvent>()
    this.subQueue = this.subQueue.filter((item) => {
      if (item.subId !== subId) return true
      if (item.type === 'event') orphans.set(item.event.id, item.event)
      return false
    })
    const groupKey = this.subs.get(subId)?.groupKey
    if (!orphans.size || groupKey === undefined) return

    this.subQueue = this.subQueue.map((item) => {
      if (item.type !== 'seen' || this.subs.get(item.subId)?.groupKey !== groupKey) return item
      const event = orphans.get(item.eventId)
      if (!event) return item
      orphans.delete(item.eventId)
      return { type: 'event', subId: item.subId, event, relayUrl: item.relayUrl }
    })
    // Nobody can deliver these anymore; let the next sighting carry the body.
    const known = this.subGroups.get(groupKey)?.known
    for (const id of orphans.keys()) known?.delete(id)
  }

  private enqueueSubItem(item: TSubBatchItem) {
    this.subQueue.push(item)
    if (this.subQueue.length >= SUB_BATCH_MAX_ITEMS) {
      this.flushSubQueue()
      return
    }
    if (!this.subFlushTimer) {
      this.subFlushTimer = setTimeout(() => this.flushSubQueue(), SUB_BATCH_FLUSH_MS)
    }
  }

  private flushSubQueue() {
    if (this.subFlushTimer) {
      clearTimeout(this.subFlushTimer)
      this.subFlushTimer = null
    }
    if (this.subQueue.length === 0) return
    const items = this.subQueue
    this.subQueue = []
    this.sendToRenderer<TSubBatchItem[]>(IPC_CHANNELS.subBatch, items)
  }

  private requestSignatureFromRenderer(
    url: string,
    operationId: string,
    authEvent: EventTemplate
  ): Promise<VerifiedEvent> {
    return new Promise((resolve, reject) => {
      if (!this.window || this.window.isDestroyed()) {
        reject(new Error('no renderer window to sign auth'))
        return
      }
      const requestId = randomUUID()
      const timer = setTimeout(() => {
        if (this.pendingAuthRequests.has(requestId)) {
          this.pendingAuthRequests.delete(requestId)
          reject(new Error('auth sign timeout'))
        }
      }, 30_000)
      this.pendingAuthRequests.set(requestId, {
        resolve: (evt) => {
          clearTimeout(timer)
          resolve(evt)
        },
        reject: (err) => {
          clearTimeout(timer)
          reject(err)
        }
      })
      this.sendToRenderer<TAuthRequestPayload>(IPC_CHANNELS.authRequest, {
        requestId,
        operationId,
        url,
        authEvent
      })
    })
  }

  private sendToRenderer<T>(channel: string, payload: T) {
    if (!this.window || this.window.isDestroyed()) return
    this.window.webContents.send(channel, payload)
  }
}
