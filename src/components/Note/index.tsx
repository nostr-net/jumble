import { ExtendedKind } from '@/constants'
import { getEventAuthorPubkey, getEventFeedTimestamp, getParentStuff } from '@/lib/event'
import { generateBech32IdFromATag, generateBech32IdFromETag, tagNameEquals } from '@/lib/tag'
import { cn } from '@/lib/utils'
import { useNarrowLayout } from '@/providers/ColumnLayoutProvider'
import { Event, kinds } from 'nostr-tools'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import ClientTag from '../ClientTag'
import FollowingBadge from '../FollowingBadge'
import { FormattedTimestamp } from '../FormattedTimestamp'
import Nip05 from '../Nip05'
import NoteContent from '../NoteContent'
import MutedNoteBadge from '../MutedNoteBadge'
import NoteOptions from '../NoteOptions'
import OpBadge from '../OpBadge'
import ParentNotePreview from '../ParentNotePreview'
import PowBadge from '../PowBadge'
import ProtectedBadge from '../ProtectedBadge'
import TranslateButton from '../TranslateButton'
import TrustScoreBadge from '../TrustScoreBadge'
import UserAvatar from '../UserAvatar'
import Username from '../Username'

function Note({
  event,
  originalNoteId,
  size = 'normal',
  className,
  hideParentNotePreview = false,
  showFull = false,
  hideHeader = false,
  gutter = false,
  opPubkey
}: {
  event: Event
  originalNoteId?: string
  size?: 'normal' | 'small'
  className?: string
  hideParentNotePreview?: boolean
  showFull?: boolean
  hideHeader?: boolean
  /** Puts the avatar in the margin, next to the text instead of above it. */
  gutter?: boolean
  opPubkey?: string
}) {
  const { t } = useTranslation()
  const narrow = useNarrowLayout()
  const { parentEventId, parentExternalContent } = useMemo(() => {
    return getParentStuff(event)
  }, [event])
  const displayPubkey = useMemo(() => getEventAuthorPubkey(event), [event])
  const reactionTargetEventId = useMemo(() => {
    if (event.kind !== kinds.Reaction && event.kind !== ExtendedKind.EXTERNAL_CONTENT_REACTION) {
      return undefined
    }
    const aTag = event.tags.findLast(tagNameEquals('a'))
    if (aTag) return generateBech32IdFromATag(aTag)
    const eTag = event.tags.findLast(tagNameEquals('e'))
    return eTag ? generateBech32IdFromETag(eTag) : undefined
  }, [event])
  const displayTimestamp = useMemo(() => getEventFeedTimestamp(event), [event])

  const avatar = <UserAvatar userId={displayPubkey} size={size === 'small' ? 'xSmall' : 'normal'} />
  const badges = (
    <>
      <FollowingBadge pubkey={displayPubkey} />
      <MutedNoteBadge event={event} />
      {opPubkey === displayPubkey && <OpBadge />}
      <TrustScoreBadge pubkey={displayPubkey} />
      <ProtectedBadge event={event} />
    </>
  )

  const body = (
    <>
      {!hideHeader && (
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {!gutter && avatar}
            {showFull ? (
              <div className="w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <Username
                    userId={displayPubkey}
                    className="flex truncate font-semibold"
                    skeletonClassName="h-4"
                  />
                  {badges}
                  <ClientTag event={event} />
                </div>
                <div className="text-muted-foreground flex items-center gap-1 text-sm">
                  <Nip05 pubkey={displayPubkey} append="·" />
                  <FormattedTimestamp
                    timestamp={displayTimestamp}
                    className="shrink-0"
                    short={narrow}
                  />
                  <PowBadge event={event} className="shrink-0" />
                </div>
              </div>
            ) : (
              <div className="text-muted-foreground flex w-0 flex-1 items-center gap-1.5 text-sm">
                <Username
                  userId={displayPubkey}
                  className={cn(
                    'text-foreground flex truncate font-semibold',
                    size === 'normal' && 'text-[0.9375rem]'
                  )}
                  skeletonClassName={size === 'small' ? 'h-3' : 'h-4'}
                />
                {badges}
                <Nip05 pubkey={displayPubkey} iconOnly={narrow} className="min-w-0 shrink-9" />
                <FormattedTimestamp timestamp={displayTimestamp} className="shrink-0" short />
                <PowBadge event={event} className="shrink-0" />
                <ClientTag event={event} />
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center">
            <TranslateButton
              event={event}
              showFull={showFull}
              className={size === 'normal' ? '' : 'pe-0'}
            />
            {size === 'normal' && (
              <NoteOptions
                event={event}
                className={cn('shrink-0 [&_svg]:size-5', !gutter && 'py-1')}
              />
            )}
          </div>
        </div>
      )}
      {!hideParentNotePreview && (
        <ParentNotePreview
          eventId={parentEventId}
          externalContent={parentExternalContent}
          className={gutter ? 'mt-1' : 'mt-2'}
        />
      )}
      {reactionTargetEventId && (
        <ParentNotePreview
          eventId={reactionTargetEventId}
          label={t('reacted to')}
          className="mt-2"
        />
      )}
      <NoteContent event={event} originalNoteId={originalNoteId} showFull={showFull} size={size} />
    </>
  )

  if (!gutter) return <div className={className}>{body}</div>

  return (
    <div className={cn('flex gap-2.5', className)}>
      {avatar}
      <div className="w-0 flex-1 text-[0.9375rem] leading-[1.45]">{body}</div>
    </div>
  )
}

export default memo(Note)
