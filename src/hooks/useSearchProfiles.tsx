import { isSearchableName } from '@/lib/feed-source'
import { useFeed } from '@/providers/FeedProvider'
import fayan from '@/services/fayan.service'
import { TProfile } from '@/types'
import { useEffect, useState } from 'react'
import { useFetchRelayInfos } from './useFetchRelayInfos'

const NO_PROFILES: TProfile[] = []

export function useSearchProfiles(search: string, limit: number) {
  const { relayUrls } = useFeed()
  const { searchableRelayUrls } = useFetchRelayInfos(relayUrls)
  const [error, setError] = useState<Error | null>(null)
  // Tied to its search, so a slow answer can't pass for the current one.
  const [result, setResult] = useState<{ search: string; profiles: TProfile[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    const fetchProfiles = async () => {
      setError(null)
      setResult(null)
      let profiles: TProfile[] = []
      if (isSearchableName(search)) {
        try {
          const fetched = await fayan.searchUsers(search, limit)
          const seen = new Set<string>()
          profiles = fetched.filter(({ pubkey }) => !seen.has(pubkey) && seen.add(pubkey))
        } catch (err) {
          if (!cancelled) setError(err as Error)
        }
      }
      if (!cancelled) setResult({ search, profiles })
    }

    fetchProfiles()
    return () => {
      cancelled = true
    }
  }, [searchableRelayUrls, search, limit])

  const isCurrent = result?.search === search
  return {
    isFetching: !isCurrent,
    error,
    profiles: isCurrent ? result.profiles : NO_PROFILES
  }
}
