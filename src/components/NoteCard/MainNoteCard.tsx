import { toNote } from '@/lib/link'
import { cn } from '@/lib/utils'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { Event } from 'nostr-tools'
import { memo } from 'react'
import NavigableCard from '@/components/NavigableCard'
import Collapsible from '../Collapsible'
import Note from '../Note'
import StuffStats from '../StuffStats'
import PinnedButton from './PinnedButton'
import RepostDescription from './RepostDescription'

function MainNoteCard({
  event,
  className,
  reposters,
  embedded,
  originalNoteId,
  pinned = false
}: {
  event: Event
  className?: string
  reposters?: string[]
  embedded?: boolean
  originalNoteId?: string
  pinned?: boolean
}) {
  const { autoLoadProfilePicture } = useContentPolicy()

  if (embedded) {
    return (
      <NavigableCard className={className} to={toNote(originalNoteId ?? event)}>
        <div className="bg-muted clickable rounded-lg p-3 transition-all duration-200 [--image-strip-bleed-start:var(--image-strip-bleed)] [--image-strip-bleed:0.75rem]">
          <Collapsible alwaysExpand>
            {pinned && <PinnedButton event={event} />}
            <RepostDescription reposters={reposters} />
            <Note size="small" event={event} originalNoteId={originalNoteId} />
          </Collapsible>
        </div>
      </NavigableCard>
    )
  }

  // Everything lines up with the text, which starts after the avatar in the margin:
  // 1rem padding, the 2.5rem avatar and a 0.625rem gap.
  const textInset = autoLoadProfilePicture ? 'ps-16.5 pe-4' : 'px-4'

  // Padding instead of margins: list rows are measured by their own height.
  return (
    <div className={cn('px-(--card-inset) pt-2', className)}>
      <NavigableCard
        className="bg-card overflow-hidden rounded-lg shadow-xs"
        to={toNote(originalNoteId ?? event)}
      >
        <div
          className={cn(
            'clickable py-3 transition-all duration-200 [--image-strip-bleed:1rem]',
            autoLoadProfilePicture
              ? '[--image-strip-bleed-start:4.125rem]'
              : '[--image-strip-bleed-start:1rem]'
          )}
        >
          <Collapsible>
            {pinned && (
              <div className={textInset}>
                <PinnedButton event={event} />
              </div>
            )}
            <RepostDescription className={textInset} reposters={reposters} />
            <Note className="px-4" gutter event={event} originalNoteId={originalNoteId} />
          </Collapsible>
          <StuffStats className={cn('mt-2.5', textInset)} stuff={event} />
        </div>
      </NavigableCard>
    </div>
  )
}

export default memo(MainNoteCard)
