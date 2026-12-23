import FollowingFeed from '@/components/FollowingFeed'
import RelayInfo from '@/components/RelayInfo'
import { useFeed } from '@/providers/FeedProvider'
import FilterFeed from './FilterFeed'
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
  if (['hashtag', 'people', 'list', 'filter'].includes(feedInfo.feedType)) {
    return <FilterFeed />
  }
  return (
    <>
      {showRelayDetails && feedInfo.feedType === 'relay' && !!feedInfo.id && (
        <RelayInfo url={feedInfo.id!} className="bg-card pt-3 pb-2" />
      )}
      <RelaysFeed />
    </>
  )
}
