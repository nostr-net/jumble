import { useRepostTarget } from '@/hooks'
import { getEventAuthorPubkey, isMentioningMutedUsers } from '@/lib/event'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { useMuteList } from '@/providers/MuteListProvider'
import { Event } from 'nostr-tools'
import { memo, useMemo } from 'react'
import MainNoteCard from './MainNoteCard'

function RepostNoteCard({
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
  const { mutePubkeySet } = useMuteList()
  const { hideContentMentioningMutedUsers } = useContentPolicy()
  const { targetEvent } = useRepostTarget(event)
  const shouldHide = useMemo(() => {
    if (!targetEvent) return true
    if (filterMutedNotes && mutePubkeySet.has(getEventAuthorPubkey(targetEvent))) {
      return true
    }
    if (
      filterMutedNotes &&
      hideContentMentioningMutedUsers &&
      isMentioningMutedUsers(targetEvent, mutePubkeySet)
    ) {
      return true
    }
    return false
  }, [targetEvent, filterMutedNotes, hideContentMentioningMutedUsers, mutePubkeySet])

  const mergedReposters = useMemo(
    () => (reposters?.includes(event.pubkey) ? reposters : [event.pubkey].concat(reposters ?? [])),
    [reposters, event.pubkey]
  )

  if (!targetEvent || shouldHide) return null

  return (
    <MainNoteCard
      className={className}
      reposters={mergedReposters}
      event={targetEvent}
      pinned={pinned}
    />
  )
}

export default memo(RepostNoteCard)
