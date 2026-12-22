import { userIdToPubkey } from '@/lib/pubkey'
import { useNostr } from '@/providers/NostrProvider'
import profileStore, { pickFreshestProfile } from '@/services/profile-store.service'
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'

export function useFetchProfile(id?: string) {
  const { profile: currentAccountProfile } = useNostr()
  const pubkey = useMemo(() => (id ? userIdToPubkey(id) : null), [id])

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!pubkey) return () => {}
      return profileStore.subscribe(pubkey, onStoreChange)
    },
    [pubkey]
  )
  const entry = useSyncExternalStore(subscribe, () =>
    pubkey ? profileStore.getSnapshot(pubkey) : undefined
  )

  // The store owns all load gating (cache hit, in-flight, per-id retry of
  // placeholder lookups). Re-running on entry changes covers the race where
  // this id's first attempt was skipped because another id's fetch for the
  // same pubkey was in flight.
  useEffect(() => {
    if (id) {
      profileStore.load(id)
    }
  }, [id, entry])

  // Share the logged-in account's profile with the store so every consumer
  // sees its updates.
  useEffect(() => {
    if (currentAccountProfile) {
      profileStore.setProfile(currentAccountProfile)
    }
  }, [currentAccountProfile])

  if (!id) {
    return { isFetching: false, error: new Error('No id provided'), profile: null }
  }

  // The account's copy is a placeholder until its profile event loads, and the
  // store can learn about a newer event first.
  const accountProfile =
    pubkey && currentAccountProfile?.pubkey === pubkey ? currentAccountProfile : null

  return {
    isFetching: entry ? entry.fetching : true,
    error: entry?.error ?? null,
    profile: accountProfile
      ? pickFreshestProfile(entry?.profile ?? null, accountProfile)
      : (entry?.profile ?? null)
  }
}
