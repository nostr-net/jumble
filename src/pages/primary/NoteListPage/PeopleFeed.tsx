import LoadFailed from '@/components/LoadFailed'
import NormalFeed from '@/components/NormalFeed'
import { Button } from '@/components/ui/button'
import { SPECIAL_FEED_ID } from '@/constants'
import { compareEvents, getReplaceableCoordinate } from '@/lib/event'
import { parseListAddress } from '@/lib/feed-source'
import { getPubkeysFromPTags } from '@/lib/tag'
import { useFeed } from '@/providers/FeedProvider'
import { useNostr } from '@/providers/NostrProvider'
import client from '@/services/client.service'
import { TFeedSubRequest } from '@/types'
import { Event, kinds, nip19 } from 'nostr-tools'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Posts of hand-picked people, or of everyone on a list. */
export default function PeopleFeed() {
  const { feedInfo } = useFeed()
  const { feedType, id, pubkeys } = feedInfo ?? {}
  const address = useMemo(
    () => (feedType === 'list' && id ? parseListAddress(id) : null),
    [feedType, id]
  )

  if (address) return <ListFeed key={id} address={address} />
  if (feedType === 'people' && pubkeys?.length) {
    // Other people are another feed: start over instead of showing the old posts.
    return <PubkeysFeed key={pubkeys.join()} feedId={SPECIAL_FEED_ID.PEOPLE} pubkeys={pubkeys} />
  }
  return null
}

function ListFeed({ address }: { address: nip19.AddressPointer }) {
  const { t } = useTranslation()
  const [list, setList] = useState<Event>()
  const [isFetching, setIsFetching] = useState(true)
  const [refreshCount, setRefreshCount] = useState(0)
  const refresh = () => setRefreshCount((count) => count + 1)

  useEffect(() => {
    let cancelled = false
    setIsFetching(true)
    client
      .fetchPeopleList(address, (event) => {
        if (cancelled) return
        setList((prev) => (prev && compareEvents(prev, event) >= 0 ? prev : event))
      })
      .catch((error) => console.error('Failed to fetch list:', error))
      .finally(() => {
        if (!cancelled) setIsFetching(false)
      })
    return () => {
      cancelled = true
    }
  }, [address, refreshCount])

  const pubkeys = useMemo(() => {
    if (!list) return []
    const members = getPubkeysFromPTags(list.tags)
    // Like your own Following feed, someone else's includes their own posts.
    return list.kind === kinds.Contacts && members.length
      ? Array.from(new Set([list.pubkey, ...members]))
      : members
  }, [list])

  if (!pubkeys.length) {
    return (
      <div className="text-muted-foreground flex flex-col items-center gap-3 px-4 pt-6 text-center text-sm">
        {isFetching ? (
          t('loading...')
        ) : (
          <>
            {t(list ? 'This list has no public members' : 'List not found')}
            <Button variant="outline" size="sm" onClick={refresh}>
              {t('Retry')}
            </Button>
          </>
        )}
      </div>
    )
  }

  return (
    <PubkeysFeed
      feedId={`list-${getReplaceableCoordinate(address.kind, address.pubkey, address.identifier)}`}
      pubkeys={pubkeys}
      onRefresh={refresh}
    />
  )
}

function PubkeysFeed({
  feedId,
  pubkeys,
  onRefresh
}: {
  feedId: string
  pubkeys: string[]
  onRefresh?: () => void
}) {
  const { pubkey: myPubkey } = useNostr()
  const [subRequests, setSubRequests] = useState<TFeedSubRequest[]>([])
  const [hasFailed, setHasFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setHasFailed(false)
    client
      .generateSubRequestsForPubkeys(pubkeys, myPubkey)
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
  }, [pubkeys, myPubkey, attempt])

  if (hasFailed) return <LoadFailed onRetry={() => setAttempt((count) => count + 1)} />

  return <NormalFeed feedId={feedId} subRequests={subRequests} onRefresh={onRefresh} isPubkeyFeed />
}
