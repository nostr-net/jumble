import { BoundedMap } from '@/lib/bounded-map'
import { getProfileFromEvent } from '@/lib/event-metadata'
import { userIdToPubkey } from '@/lib/pubkey'
import client from '@/services/client.service'
import { TProfile } from '@/types'
import { Event as NEvent, kinds } from 'nostr-tools'

export type TProfileEntry = {
  profile: TProfile | null
  error: Error | null
  fetching: boolean
  // true once a lookup settled, including misses and failures, so they are
  // not retried on every mount within the session
  fetched: boolean
}

/**
 * Only event-backed profiles carry created_at; anything else is a placeholder
 * that must never replace one. Ties keep `current`.
 */
export function pickFreshestProfile(
  current: TProfile | null,
  incoming: TProfile | null
): TProfile | null {
  if (!incoming) return current
  if (!current) return incoming
  if (!current.created_at) return incoming
  return (incoming.created_at ?? 0) > current.created_at ? incoming : current
}

/**
 * Session-scoped, module-level profile cache shared by every useFetchProfile
 * hook instance. Deduplicates concurrent lookups per pubkey and fans the
 * result out to all subscribed hooks, so a feed row's avatar, username and
 * NIP-05 hooks trigger a single client.fetchProfile call.
 */
class ProfileStoreService {
  static instance: ProfileStoreService

  private entries = new BoundedMap<string, TProfileEntry>({ maxSize: 5_000 })
  private pending = new Map<string, Promise<void>>()
  private listeners = new Map<string, Set<() => void>>()
  private triedIds = new BoundedMap<string, Set<string>>({ maxSize: 5_000 })
  private clientListenersAttached = false

  constructor() {
    if (ProfileStoreService.instance) {
      return ProfileStoreService.instance
    }
    ProfileStoreService.instance = this
  }

  // Attach client listeners lazily rather than at module import time, so
  // importing this module never touches the (possibly mocked) client service.
  private ensureClientListeners() {
    if (this.clientListenersAttached) return
    this.clientListenersAttached = true

    // Published events are emitted by the client as 'newEvent'; 'profileUpdated'
    // carries fresher kind-0 events discovered through cache updates and the
    // background stale-profile refresh. Both keep cached entries from going stale.
    client.addEventListener('newEvent', this.handleNewEvent)
    client.addEventListener('profileUpdated', this.handleProfileUpdated)
  }

  getSnapshot(pubkey: string): TProfileEntry | undefined {
    this.ensureClientListeners()
    return this.entries.get(pubkey)
  }

  subscribe(pubkey: string, listener: () => void): () => void {
    this.ensureClientListeners()
    let set = this.listeners.get(pubkey)
    if (!set) {
      set = new Set()
      this.listeners.set(pubkey, set)
    }
    set.add(listener)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(pubkey)
    }
  }

  load(id: string): void {
    this.ensureClientListeners()
    const pubkey = userIdToPubkey(id)
    if (this.pending.has(pubkey)) return

    const existing = this.entries.get(pubkey)
    if (existing) {
      if (existing.fetching) return
      // Event-sourced profiles carry created_at; they never need another lookup.
      if (existing.profile?.created_at) return

      // A placeholder (profile not found), a miss or a failure may be retried
      // once per distinct id: an nprofile carries relay hints that a bare
      // hex/npub lookup cannot use, so the first lookup failing by pubkey must
      // not block a later nprofile lookup for the same pubkey.
      if (this.triedIds.get(pubkey)?.has(id)) return
    }

    let tried = this.triedIds.get(pubkey)
    if (!tried) {
      tried = new Set()
      this.triedIds.set(pubkey, tried)
    }
    tried.add(id)

    this.entries.set(pubkey, {
      profile: existing?.profile ?? null,
      error: null,
      fetching: true,
      fetched: existing?.fetched ?? false
    })

    const promise = (async () => {
      try {
        const profile = await client.fetchProfile(id)
        this.settle(pubkey, profile, null)
      } catch (err) {
        this.settle(pubkey, null, err instanceof Error ? err : new Error(String(err)))
      } finally {
        this.pending.delete(pubkey)
      }
    })()
    this.pending.set(pubkey, promise)
    this.notify(pubkey)
  }

  /**
   * Push externally observed profile data (the logged-in account's profile,
   * a freshly published kind-0 event) into the store.
   */
  setProfile(profile: TProfile): void {
    this.ensureClientListeners()
    const existing = this.entries.get(profile.pubkey)
    const freshest = pickFreshestProfile(existing?.profile ?? null, profile)
    if (existing && existing.profile === freshest) return

    // An in-flight lookup may still find something newer, so it stays pending.
    this.entries.set(profile.pubkey, {
      profile: freshest,
      error: null,
      fetching: existing?.fetching ?? false,
      fetched: existing?.fetched || !!profile.created_at
    })
    this.notify(profile.pubkey)
  }

  private settle(pubkey: string, profile: TProfile | null, error: Error | null) {
    // Data may have been pushed in while the lookup was in flight; keep whichever
    // is fresher.
    const freshest = pickFreshestProfile(this.entries.get(pubkey)?.profile ?? null, profile)
    this.entries.set(pubkey, {
      profile: freshest,
      error: freshest?.created_at ? null : error,
      fetching: false,
      fetched: true
    })
    this.notify(pubkey)
  }

  private notify(pubkey: string) {
    this.listeners.get(pubkey)?.forEach((listener) => listener())
  }

  private handleNewEvent = (data: Event) => {
    const { event } = (data as CustomEvent<{ event: NEvent }>).detail
    if (event.kind !== kinds.Metadata) return
    this.applyProfileEvent(event)
  }

  private handleProfileUpdated = (data: Event) => {
    const event = (data as CustomEvent<NEvent>).detail
    if (!event || event.kind !== kinds.Metadata) return
    this.applyProfileEvent(event)
  }

  private applyProfileEvent(event: NEvent) {
    this.setProfile(getProfileFromEvent(event))
  }
}

const instance = new ProfileStoreService()

export default instance
