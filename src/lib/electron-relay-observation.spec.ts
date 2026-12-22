import type { Event as NEvent, Filter } from 'nostr-tools'
import type { BrowserWindow } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IRelay, TSubHandlers } from '@/types/relay-pool'
import type { RelayObserver } from './relay-observation'
import type { TElectronBridge, TElectronRelayBridge } from '../../electron/shared/ipc-types'
import { IPC_CHANNELS } from '../../electron/shared/ipc-types'

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  getBridge: vi.fn(),
  physicalRelays: new Map<string, IRelay>(),
  observe: undefined as RelayObserver | undefined
}))
vi.mock('electron', () => ({ app: { getVersion: () => 'test' } }))
vi.mock('./platform', () => ({ getElectronBridge: mocks.getBridge }))
vi.mock('./relay-pool-lifecycle', () => ({ observeRelayPoolLifecycle: () => {} }))
vi.mock('@/services/relay-observation.service', () => ({ default: { record: mocks.record } }))
vi.mock('./smart-pool', () => ({
  SmartPool: class {
    constructor(options: { observe?: RelayObserver }) {
      mocks.observe = options.observe
    }
    getRelay(url: string) {
      return mocks.physicalRelays.get(url)!
    }
  }
}))

import { RelayManager } from '../../electron/main/relay-manager'
import { ElectronPool } from './electron-pool'
import { subscribeRelays } from './relay-subscription'
import { publishRelayEvent } from './relay-publication'

const url = 'wss://relay.example/'
const event = { id: 'a'.repeat(64) } as NEvent

function setup() {
  const callbacks = new Map<string, (payload: never) => void>()
  const manager = new RelayManager()
  manager.attachWindow({
    isDestroyed: () => false,
    webContents: { send: (channel: string, payload: never) => callbacks.get(channel)?.(payload) }
  } as unknown as BrowserWindow)
  const listen = (channel: string) => (callback: (payload: never) => void) => {
    callbacks.set(channel, callback)
    return () => {
      callbacks.delete(channel)
    }
  }
  const relayBridge = {
    onObservation: listen(IPC_CHANNELS.observation),
    onSubBatch: listen(IPC_CHANNELS.subBatch),
    onAuthRequest: listen(IPC_CHANNELS.authRequest),
    subscribe: async (id: string, relayUrl: string, filters: Filter[], groupId?: string) =>
      manager.subscribe(id, relayUrl, filters, groupId),
    closeSub: async (id: string) => manager.closeSub(id),
    drainSub: async (id: string) => manager.drainSub(id),
    auth: async (relayUrl: string, operationId: string) => manager.auth(relayUrl, operationId),
    publish: async (relayUrl: string, evt: NEvent, timeout: number, id?: string) => {
      try {
        await manager.publish(relayUrl, evt, timeout, id)
      } catch (error) {
        throw new Error(
          `Error invoking remote method 'relay:publish': Error: ${(error as Error).message}`,
          { cause: error }
        )
      }
    }
  } as unknown as TElectronRelayBridge
  mocks.getBridge.mockReturnValue({ relay: relayBridge } as TElectronBridge)
  return { manager, pool: new ElectronPool() }
}

beforeEach(() => {
  vi.useFakeTimers()
  mocks.record.mockReset()
  mocks.physicalRelays.clear()
})
afterEach(() => vi.useRealTimers())

describe('Electron subscription batches', () => {
  const relayUrls = ['wss://a.example/', 'wss://b.example/']

  async function open(createHandlers: (index: number) => TSubHandlers) {
    const physical: TSubHandlers[] = []
    relayUrls.forEach((relayUrl, index) =>
      mocks.physicalRelays.set(relayUrl, {
        url: relayUrl,
        publishTimeout: 10_000,
        publish: async () => {},
        auth: async () => {},
        subscribe: (_filters, handlers) => {
          physical[index] = handlers
          return { close: () => {}, drain: () => handlers.ondrained?.() }
        }
      })
    )
    const { pool } = setup()
    const subs = relayUrls.map((relayUrl, index) =>
      pool.getRelay(relayUrl).subscribe([{}], createHandlers(index))
    )
    await Promise.resolve()
    return { physical, subs }
  }

  it('delivers events, EOSE and terminal closes without waiting for the batch timer', async () => {
    const calls: unknown[] = []
    const { physical } = await open(() => ({
      onevent: () => calls.push('event'),
      oneose: (complete, at) => calls.push([complete, at]),
      onclose: (reason) => calls.push(reason)
    }))
    physical[0].onevent?.(event)
    physical[0].oneose?.(true, 123)
    physical[0].onclose?.('auth-required: sign in')
    expect(calls).toEqual(['event', [true, 123], 'auth-required: sign in'])
  })

  it('hands the only queued body to a surviving group member', async () => {
    const known = new Set<string>()
    const alreadyHaveEvent = (id: string) => known.has(id) || !known.add(id)
    const onevent = vi.fn()
    const { physical, subs } = await open(() => ({ alreadyHaveEvent, onevent }))
    physical[0].onevent?.(event)
    physical[1].onevent?.(event)
    subs[0].close()
    await vi.advanceTimersByTimeAsync(20)
    expect(onevent).toHaveBeenCalledExactlyOnceWith(event)
  })

  it('resends a body that was discarded before anyone else saw the event', async () => {
    const alreadyHaveEvent = () => false
    const onevent = vi.fn()
    const { physical, subs } = await open(() => ({ alreadyHaveEvent, onevent }))
    physical[0].onevent?.(event)
    subs[0].close()
    physical[1].onevent?.(event)
    await vi.advanceTimersByTimeAsync(20)
    expect(onevent).toHaveBeenCalledExactlyOnceWith(event)
  })

  it('keeps dispatching a batch after a handler throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onevent = vi.fn()
    const { physical } = await open((index) => ({
      onevent: () => {
        if (index === 0) throw new Error('broken handler')
        onevent()
      }
    }))
    physical[0].onevent?.(event)
    physical[1].onevent?.(event)
    await vi.advanceTimersByTimeAsync(20)
    expect(onevent).toHaveBeenCalledOnce()
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
  })

  it('reports an event replayed by the same relay only once', async () => {
    const receivedEvent = vi.fn()
    const { physical } = await open(() => ({ receivedEvent }))
    physical[0].onevent?.(event)
    await vi.advanceTimersByTimeAsync(20)
    physical[0].onevent?.(event)
    await vi.advanceTimersByTimeAsync(20)
    expect(receivedEvent).toHaveBeenCalledOnce()
  })

  it('delivers queued events ahead of the drain answer', async () => {
    const calls: string[] = []
    const { physical, subs } = await open(() => ({
      onevent: () => calls.push('event'),
      ondrained: () => calls.push('drained')
    }))
    physical[0].onevent?.(event)
    subs[0].drain?.()
    expect(calls).toEqual(['event', 'drained'])
  })
})

describe('Electron relay observation transport', () => {
  it('transports first matching data and deduplicates it before application delivery', async () => {
    let handlers!: TSubHandlers
    mocks.physicalRelays.set(url, {
      url,
      publishTimeout: 10000,
      publish: async () => {},
      auth: async () => {},
      subscribe: (_filters, value) => {
        handlers = value
        return { close: () => {} }
      }
    })
    const { pool } = setup()
    const observe = vi.fn()
    const onevent = vi.fn()
    subscribeRelays(pool, [url], [{}], { observe, onevent, alreadyHaveEvent: () => true })
    await Promise.resolve()
    await Promise.resolve()
    handlers.onrequest?.(Date.now())
    await vi.advanceTimersByTimeAsync(120)
    handlers.ondata?.(Date.now())
    handlers.ondata?.(Date.now())
    handlers.onevent?.(event)
    handlers.oneose?.()
    await vi.advanceTimersByTimeAsync(10000)
    expect(observe).toHaveBeenCalledOnce()
    expect(observe).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'read-time', duration: 120 })
    )
    expect(onevent).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    'preserves the real-EOSE completion bit across IPC (%s)',
    async (complete) => {
      let handlers!: TSubHandlers
      mocks.physicalRelays.set(url, {
        url,
        publishTimeout: 10000,
        publish: async () => {},
        auth: async () => {},
        subscribe: (_filters, value) => {
          handlers = value
          return { close: () => {} }
        }
      })
      const { pool } = setup()
      const onReadComplete = vi.fn()
      const oneose = vi.fn()
      const sub = subscribeRelays(pool, [url], [{}], { onReadComplete, oneose })
      await Promise.resolve()
      await Promise.resolve()
      handlers.oneose?.(complete)
      await vi.advanceTimersByTimeAsync(20)
      expect(oneose).toHaveBeenCalledExactlyOnceWith(true, expect.any(Number))
      if (complete) expect(onReadComplete).toHaveBeenCalledExactlyOnceWith(url)
      else expect(onReadComplete).not.toHaveBeenCalled()
      sub.close()
    }
  )

  it('preserves auth-required across IPC errors and records one successful logical write', async () => {
    let attempts = 0
    mocks.physicalRelays.set(url, {
      url,
      publishTimeout: 10000,
      auth: vi.fn(async () => {}),
      subscribe: () => ({ close: () => {} }),
      publish: async (_event, onstart) => {
        onstart?.(Date.now())
        await new Promise((resolve) => setTimeout(resolve, 100))
        if (++attempts === 1) throw new Error('auth-required: please auth')
      }
    })
    const { pool } = setup()
    const relay = await pool.ensureRelay(url)
    const observe = vi.fn()
    const promise = publishRelayEvent(relay, event, observe, () =>
      relay.auth(async () => event as never).then(() => undefined)
    )
    await vi.advanceTimersByTimeAsync(200)
    await promise
    expect(attempts).toBe(2)
    expect(mocks.physicalRelays.get(url)!.auth).toHaveBeenCalledOnce()
    expect(observe).toHaveBeenCalledOnce()
    expect(observe).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'write-time', duration: 200 })
    )
  })

  it('forwards main-process connection observations into renderer storage', () => {
    setup()
    const observation = { type: 'connection' as const, url, at: Date.now(), duration: 150 }
    mocks.observe?.(observation)
    expect(mocks.record).toHaveBeenCalledWith(observation)
  })
})
