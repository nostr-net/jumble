import NormalFeed from '@/components/NormalFeed'
import { SPECIAL_FEED_ID } from '@/constants'
import { getDefaultRelayUrls } from '@/lib/relay'
import { useFeed } from '@/providers/FeedProvider'
import { TFeedSubRequest } from '@/types'
import { useMemo } from 'react'

export default function HashtagFeed() {
  const { feedInfo } = useFeed()
  const hashtag = feedInfo?.feedType === 'hashtag' ? feedInfo.hashtag : undefined
  const subRequests = useMemo<TFeedSubRequest[]>(
    () => (hashtag ? [{ urls: getDefaultRelayUrls(), filter: { '#t': [hashtag] } }] : []),
    [hashtag]
  )

  if (!hashtag) {
    return null
  }

  return (
    <NormalFeed
      feedId={SPECIAL_FEED_ID.HASHTAG}
      subRequests={subRequests}
      showRelayCloseReason
      disable24hMode
    />
  )
}
