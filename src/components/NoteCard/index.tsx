import { UserAvatarSkeleton } from '@/components/UserAvatar'
import { Skeleton } from '@/components/ui/skeleton'
import { NSFW_DISPLAY_POLICY } from '@/constants'
import { useZapReceiptValidation } from '@/hooks'
import { getEventAuthorPubkey, isMentioningMutedUsers, isNsfwEvent } from '@/lib/event'
import { cn } from '@/lib/utils'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { useMuteList } from '@/providers/MuteListProvider'
import { useNostr } from '@/providers/NostrProvider'
import { Event, kinds } from 'nostr-tools'
import { memo, useMemo } from 'react'
import MainNoteCard from './MainNoteCard'
import RepostNoteCard from './RepostNoteCard'

function NoteCard({
  event,
  className,
  filterMutedNotes = true,
  pinned = false,
  reposters
}: {
  event: Event
  className?: string
  filterMutedNotes?: boolean
  pinned?: boolean
  reposters?: string[]
}) {
  const { pubkey } = useNostr()
  const { mutePubkeySet } = useMuteList()
  const { hideContentMentioningMutedUsers, nsfwDisplayPolicy } = useContentPolicy()
  const validZapReceipt = useZapReceiptValidation(event)
  const shouldHide = useMemo(() => {
    if (pubkey && event.pubkey === pubkey) return false
    if (filterMutedNotes && mutePubkeySet.has(getEventAuthorPubkey(event))) {
      return true
    }
    if (
      filterMutedNotes &&
      hideContentMentioningMutedUsers &&
      isMentioningMutedUsers(event, mutePubkeySet)
    ) {
      return true
    }
    if (nsfwDisplayPolicy === NSFW_DISPLAY_POLICY.HIDE && isNsfwEvent(event)) {
      return true
    }
    return false
  }, [
    event,
    pubkey,
    filterMutedNotes,
    mutePubkeySet,
    hideContentMentioningMutedUsers,
    nsfwDisplayPolicy
  ])
  if (shouldHide || validZapReceipt !== true) return null

  if (event.kind === kinds.Repost || event.kind === kinds.GenericRepost) {
    return (
      <RepostNoteCard
        event={event}
        className={className}
        filterMutedNotes={filterMutedNotes}
        pinned={pinned}
        reposters={reposters}
      />
    )
  }
  return <MainNoteCard event={event} className={className} pinned={pinned} reposters={reposters} />
}

export default memo(NoteCard)

export function NoteCardLoadingSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('px-(--card-inset) pt-2', className)}>
      <div className="bg-card flex gap-2.5 rounded-lg px-4 py-3 shadow-xs">
        <UserAvatarSkeleton className="h-10 w-10" />
        <div className="w-0 flex-1 space-y-2.5 py-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  )
}
