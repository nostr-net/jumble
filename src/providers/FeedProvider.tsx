import { IS_COMMUNITY_MODE, COMMUNITY_RELAY_SETS, COMMUNITY_RELAYS } from '@/constants'
import { isSameFeed, normalizeFeedFilter } from '@/lib/feed-source'
import { isWebsocketUrl, normalizeUrl } from '@/lib/url'
import storage from '@/services/local-storage.service'
import { TFeedFilter, TFeedInfo, TFeedType } from '@/types'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useFavoriteRelays } from './FavoriteRelaysProvider'
import { useNostr } from './NostrProvider'

type TSwitchFeedOptions = {
  activeRelaySetId?: string | null
  pubkey?: string | null
  relay?: string | null
  hashtag?: string | null
  pubkeys?: string[]
  listId?: string
  name?: string
  filter?: TFeedFilter
}

type TFeedContext = {
  feedInfo: TFeedInfo
  relayUrls: string[]
  isReady: boolean
  switchFeed: (feedType: TFeedType | null, options?: TSwitchFeedOptions) => void
  switchToFeed: (feedInfo: NonNullable<TFeedInfo>) => void
}

type TFeedScope = {
  feedInfo: TFeedInfo
  onFeedInfoChange: (feedInfo: TFeedInfo) => void
}

const FeedContext = createContext<TFeedContext | undefined>(undefined)

export const useFeed = () => {
  const context = useContext(FeedContext)
  if (!context) {
    throw new Error('useFeed must be used within a FeedProvider')
  }
  return context
}

export function FeedProvider({
  scope,
  children
}: {
  scope?: TFeedScope
  children: React.ReactNode
}) {
  const { pubkey, isInitialized, retryAccountRead } = useNostr()
  const { relaySets, isLoadingRelaySets } = useFavoriteRelays()
  const [relayUrls, setRelayUrls] = useState<string[]>([])
  const [isReady, setIsReady] = useState(false)
  const [feedInfo, setFeedInfo] = useState<TFeedInfo>(null)
  const feedInfoRef = useRef<TFeedInfo>(feedInfo)
  // A relay set that was requested before the favorites finished loading. Any later
  // request replaces it. `restoring` marks a feed its owner already knows about.
  const [pendingRelaySet, setPendingRelaySet] = useState<{ id: string; restoring: boolean } | null>(
    null
  )
  const isScoped = !!scope
  const scopeFeedInfo = scope?.feedInfo ?? null
  const scopeFeedInfoRef = useRef<TFeedInfo>(scopeFeedInfo)
  const onFeedInfoChangeRef = useRef(scope?.onFeedInfoChange)

  useEffect(() => {
    scopeFeedInfoRef.current = scopeFeedInfo
    onFeedInfoChangeRef.current = scope?.onFeedInfoChange
  })

  const applyFeed = useCallback(
    (newFeedInfo: NonNullable<TFeedInfo>, urls: string[], restoring: boolean) => {
      feedInfoRef.current = newFeedInfo
      setFeedInfo(newFeedInfo)
      setRelayUrls(urls)
      if (!isScoped) {
        storage.setFeedInfo(newFeedInfo, pubkey)
      } else if (!restoring) {
        onFeedInfoChangeRef.current?.(newFeedInfo)
      }
      setIsReady(true)
    },
    [isScoped, pubkey]
  )

  // Without a feed, pages offer the feed chooser. The stored selection is kept, so a
  // relay set that is missing now can still come back.
  const clearFeed = useCallback(() => {
    feedInfoRef.current = null
    setFeedInfo(null)
    setRelayUrls([])
    setIsReady(true)
  }, [])

  const openFeed = useCallback(
    (feedType: TFeedType | null, options: TSwitchFeedOptions, restoring: boolean) => {
      setPendingRelaySet(null)
      if (!feedType) {
        clearFeed()
        return
      }
      if (feedType === 'relay') {
        const normalizedUrl = normalizeUrl(options.relay ?? '')
        if (normalizedUrl && isWebsocketUrl(normalizedUrl)) {
          applyFeed({ feedType, id: normalizedUrl }, [normalizedUrl], restoring)
          return
        }
      }
      if (feedType === 'relays') {
        const id = options.activeRelaySetId
        const relaySet =
          relaySets.find((set) => set.id === id) ??
          // Community sets are fixed by the build, so a stale stored id has no
          // meaning anymore; the home feed opens the default one.
          (IS_COMMUNITY_MODE && !isScoped ? COMMUNITY_RELAY_SETS[0] : undefined)
        if (relaySet) {
          applyFeed({ feedType, id: relaySet.id }, relaySet.relayUrls, restoring)
        } else if (id) {
          setIsReady(false)
          setPendingRelaySet({ id, restoring })
        } else {
          clearFeed()
        }
        return
      }
      if ((feedType === 'following' || feedType === 'pinned') && options.pubkey) {
        applyFeed({ feedType }, [], restoring)
        return
      }
      if (feedType === 'hashtag' && options.hashtag) {
        applyFeed({ feedType, hashtag: options.hashtag }, [], restoring)
        return
      }
      if (feedType === 'people' && options.pubkeys?.length) {
        applyFeed({ feedType, pubkeys: options.pubkeys }, [], restoring)
        return
      }
      if (feedType === 'list' && options.listId) {
        applyFeed({ feedType, id: options.listId, name: options.name }, [], restoring)
        return
      }
      const filter = feedType === 'filter' ? normalizeFeedFilter(options.filter) : null
      if (filter) {
        applyFeed({ feedType, filter }, filter.relays, restoring)
        return
      }
      setIsReady(true)
    },
    [applyFeed, clearFeed, isScoped, relaySets]
  )

  useEffect(() => {
    if (!pendingRelaySet) return
    const relaySet = relaySets.find((set) => set.id === pendingRelaySet.id)
    if (relaySet) {
      applyFeed(
        { feedType: 'relays', id: relaySet.id },
        relaySet.relayUrls,
        pendingRelaySet.restoring
      )
    } else if (isLoadingRelaySets && !retryAccountRead) {
      // A failed account read never finishes loading on its own.
      return
    } else {
      clearFeed()
    }
    setPendingRelaySet(null)
  }, [pendingRelaySet, relaySets, isLoadingRelaySets, retryAccountRead, applyFeed, clearFeed])

  const switchFeed = useCallback(
    (feedType: TFeedType | null, options: TSwitchFeedOptions = {}) =>
      openFeed(feedType, options, false),
    [openFeed]
  )

  const openFeedInfo = useCallback(
    (feedInfo: NonNullable<TFeedInfo>, restoring: boolean) =>
      openFeed(
        feedInfo.feedType,
        {
          activeRelaySetId: feedInfo.id,
          relay: feedInfo.id,
          hashtag: feedInfo.hashtag,
          pubkeys: feedInfo.pubkeys,
          listId: feedInfo.id,
          name: feedInfo.name,
          filter: feedInfo.filter,
          pubkey
        },
        restoring
      ),
    [openFeed, pubkey]
  )

  const switchToFeed = useCallback(
    (feedInfo: NonNullable<TFeedInfo>) => openFeedInfo(feedInfo, false),
    [openFeedInfo]
  )

  useEffect(() => {
    if (!isInitialized) return

    const currentFeedInfo = feedInfoRef.current
    if (currentFeedInfo) {
      // Only these feeds depend on the account.
      if (currentFeedInfo.feedType === 'following' || currentFeedInfo.feedType === 'pinned') {
        openFeed(pubkey ? currentFeedInfo.feedType : null, { pubkey }, true)
      }
      return
    }

    let feedInfo: TFeedInfo = null
    if (isScoped) {
      feedInfo = scopeFeedInfoRef.current
    } else {
      if (pubkey) {
        feedInfo =
          storage.getFeedInfo(pubkey) ?? (IS_COMMUNITY_MODE ? null : { feedType: 'following' })
      }
      if (!feedInfo && IS_COMMUNITY_MODE) {
        feedInfo =
          COMMUNITY_RELAY_SETS.length > 0
            ? { feedType: 'relays', id: COMMUNITY_RELAY_SETS[0].id }
            : { feedType: 'relay', id: COMMUNITY_RELAYS[0] }
      }
    }

    if (feedInfo) openFeedInfo(feedInfo, true)
    else openFeed(null, {}, true)
  }, [pubkey, isInitialized, isScoped])

  // Another tab can change the feed of a column that is already open here.
  useEffect(() => {
    if (!isInitialized || !scopeFeedInfo) return
    if (!isSameFeed(feedInfoRef.current, scopeFeedInfo)) openFeedInfo(scopeFeedInfo, true)
  }, [scopeFeedInfo])

  const value = useMemo(
    () => ({
      feedInfo,
      relayUrls,
      isReady,
      switchFeed,
      switchToFeed
    }),
    [feedInfo, relayUrls, isReady, switchFeed, switchToFeed]
  )

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>
}
