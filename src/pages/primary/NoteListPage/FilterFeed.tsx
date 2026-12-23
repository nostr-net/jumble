import LoadFailed from '@/components/LoadFailed'
import NormalFeed from '@/components/NormalFeed'
import { Button } from '@/components/ui/button'
import { SPECIAL_FEED_ID } from '@/constants'
import { compareEvents, getReplaceableCoordinate } from '@/lib/event'
import { getFeedFilter, parseListAddress } from '@/lib/feed-source'
import { getDefaultRelayUrls } from '@/lib/relay'
import { getPubkeysFromPTags } from '@/lib/tag'
import { useFeed } from '@/providers/FeedProvider'
import { useNostr } from '@/providers/NostrProvider'
import client from '@/services/client.service'
import { TFeedFilter, TFeedInfo, TFeedSubRequest } from '@/types'
import { Event, kinds } from 'nostr-tools'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Identifies the feed in per-feed settings. */
function getFeedId({ feedType, id }: NonNullable<TFeedInfo>, filter: TFeedFilter) {
  if (feedType === 'hashtag') return SPECIAL_FEED_ID.HASHTAG
  if (feedType === 'people') return SPECIAL_FEED_ID.PEOPLE
  const address = feedType === 'list' && id ? parseListAddress(id) : null
  return address
    ? `list-${getReplaceableCoordinate(address.kind, address.pubkey, address.identifier)}`
    : `filter-${JSON.stringify(filter)}`
}

/** Posts with any of the hashtags, by any of the people, on any of the relays. */
export default function FilterFeed() {
  const { feedInfo } = useFeed()
  const filter = useMemo(() => getFeedFilter(feedInfo), [feedInfo])
  if (!feedInfo) return null

  const Feed = filter.lists.length ? ListsFeed : AuthorsFeed
  // Another filter is another feed: start over instead of showing the old posts.
  return (
    <Feed
      key={JSON.stringify(filter)}
      feedId={getFeedId(feedInfo, filter)}
      filter={filter}
      authors={filter.pubkeys}
    />
  )
}

type TFeedProps = {
  feedId: string
  filter: TFeedFilter
  /** Empty for posts by anyone. */
  authors: string[]
  onRefresh?: () => void
}

/** Finds out who is on the lists first. */
function ListsFeed({ feedId, filter, authors }: TFeedProps) {
  const { t } = useTranslation()
  const [listMap, setListMap] = useState<ReadonlyMap<string, Event>>(new Map())
  const [isFetching, setIsFetching] = useState(true)
  const [refreshCount, setRefreshCount] = useState(0)
  const refresh = () => setRefreshCount((count) => count + 1)

  useEffect(() => {
    let cancelled = false
    setIsFetching(true)
    const fetchList = async (id: string) => {
      const address = parseListAddress(id)
      if (!address) return
      await client.fetchPeopleList(address, (event) => {
        if (cancelled) return
        setListMap((prev) => {
          const known = prev.get(id)
          return known && compareEvents(known, event) >= 0 ? prev : new Map(prev).set(id, event)
        })
      })
    }
    Promise.allSettled(filter.lists.map(({ id }) => fetchList(id))).then((results) => {
      for (const result of results) {
        if (result.status === 'rejected') console.error('Failed to fetch list:', result.reason)
      }
      if (!cancelled) setIsFetching(false)
    })
    return () => {
      cancelled = true
    }
  }, [filter.lists, refreshCount])

  const allAuthors = useMemo(() => {
    const result = new Set(authors)
    for (const list of listMap.values()) {
      const members = getPubkeysFromPTags(list.tags)
      // Like your own Following feed, someone else's includes their own posts.
      if (list.kind === kinds.Contacts && members.length) result.add(list.pubkey)
      members.forEach((pubkey) => result.add(pubkey))
    }
    return Array.from(result)
  }, [authors, listMap])

  // Without anyone to filter by, the feed would show everybody's posts.
  if (!allAuthors.length) {
    return (
      <div className="text-muted-foreground flex flex-col items-center gap-3 px-4 pt-6 text-center text-sm">
        {isFetching ? (
          t('loading...')
        ) : (
          <>
            {t(listMap.size ? 'This list has no public members' : 'List not found')}
            <Button variant="outline" size="sm" onClick={refresh}>
              {t('Retry')}
            </Button>
          </>
        )}
      </div>
    )
  }

  return <AuthorsFeed feedId={feedId} filter={filter} authors={allAuthors} onRefresh={refresh} />
}

function AuthorsFeed({ feedId, filter, authors, onRefresh }: TFeedProps) {
  const { pubkey: myPubkey } = useNostr()
  const [subRequests, setSubRequests] = useState<TFeedSubRequest[]>([])
  const [hasFailed, setHasFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const { hashtags, relays } = filter

  useEffect(() => {
    let cancelled = false
    const getSubRequests = async (): Promise<TFeedSubRequest[]> => {
      const tagFilter = hashtags.length ? { '#t': hashtags } : {}
      if (relays.length || !authors.length) {
        const authorFilter = authors.length ? { authors } : {}
        return [
          {
            urls: relays.length ? relays : getDefaultRelayUrls(),
            filter: { ...tagFilter, ...authorFilter }
          }
        ]
      }
      const requests = await client.generateSubRequestsForPubkeys(authors, myPubkey)
      return requests.map(({ urls, filter }) => ({ urls, filter: { ...filter, ...tagFilter } }))
    }

    setHasFailed(false)
    getSubRequests()
      .then((requests) => {
        if (!cancelled) setSubRequests(requests)
      })
      .catch((error) => {
        console.error('Failed to find relays for people:', error)
        if (!cancelled) setHasFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [authors, hashtags, relays, myPubkey, attempt])

  if (hasFailed) return <LoadFailed onRetry={() => setAttempt((count) => count + 1)} />

  return (
    <NormalFeed
      feedId={feedId}
      subRequests={subRequests}
      onRefresh={onRefresh}
      isPubkeyFeed={authors.length > 0}
      onlyFromRelays={relays.length > 0}
      showRelayCloseReason={relays.length > 0 || !authors.length}
      disable24hMode={hashtags.length > 0}
    />
  )
}
