import FollowingFeed from '@/components/FollowingFeed'
import RelayInfo from '@/components/RelayInfo'
import { useFeed } from '@/providers/FeedProvider'
import HashtagFeed from './HashtagFeed'
import PeopleFeed from './PeopleFeed'
import PinnedFeed from './PinnedFeed'
import RelaysFeed from './RelaysFeed'

export default function FeedContent({ showRelayDetails = false }: { showRelayDetails?: boolean }) {
  const { feedInfo } = useFeed()

  if (!feedInfo) {
    return null
  }
  if (feedInfo.feedType === 'following') {
    return <FollowingFeed />
  }
  if (feedInfo.feedType === 'pinned') {
    return <PinnedFeed />
  }
  if (feedInfo.feedType === 'hashtag') {
    return <HashtagFeed />
  }
  if (feedInfo.feedType === 'people' || feedInfo.feedType === 'list') {
    return <PeopleFeed />
  }
  return (
    <>
      {showRelayDetails && feedInfo.feedType === 'relay' && !!feedInfo.id && (
        <RelayInfo url={feedInfo.id!} className="mb-2 pt-3" />
      )}
      <RelaysFeed />
    </>
  )
}
