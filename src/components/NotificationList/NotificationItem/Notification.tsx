import NavigableCard from '@/components/NavigableCard'
import ContentPreview from '@/components/ContentPreview'
import { FormattedTimestamp } from '@/components/FormattedTimestamp'
import ProfileOptions from '@/components/ProfileOptions'
import StuffStats from '@/components/StuffStats'
import TrustScoreBadge from '@/components/TrustScoreBadge'
import { Skeleton } from '@/components/ui/skeleton'
import UserAvatar, { SimpleUserAvatar, UserAvatarSkeleton } from '@/components/UserAvatar'
import Username from '@/components/Username'
import { NOTIFICATION_LIST_STYLE } from '@/constants'
import { getEventAuthorPubkey } from '@/lib/event'
import { toNote, toProfile } from '@/lib/link'
import { cn } from '@/lib/utils'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { useNostr } from '@/providers/NostrProvider'
import { useNotification } from '@/providers/NotificationProvider'
import { useUserPreferences } from '@/providers/UserPreferencesProvider'
import { NostrEvent } from 'nostr-tools'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export default function Notification({
  icon,
  notificationId,
  sender,
  sentAt,
  description,
  otherNoteDescription,
  middle = null,
  targetEvent,
  targetIsContext = false,
  targetPath,
  isNew = false,
  showStats = false,
  onVisibilityChange
}: {
  icon: React.ReactNode
  notificationId: string
  sender: string
  sentAt: number
  description: string
  otherNoteDescription?: string
  middle?: React.ReactNode
  targetEvent?: NostrEvent
  targetIsContext?: boolean
  targetPath?: string
  isNew?: boolean
  showStats?: boolean
  onVisibilityChange?: (isVisible: boolean) => void
}) {
  const { t } = useTranslation()
  const { pubkey } = useNostr()
  const { isNotificationRead, markNotificationAsRead } = useNotification()
  const { autoLoadProfilePicture } = useContentPolicy()
  const { notificationListStyle } = useUserPreferences()
  const unread = useMemo(
    () => isNew && !isNotificationRead(notificationId),
    [isNew, isNotificationRead, notificationId]
  )
  const onVisibilityChangeRef = useRef(onVisibilityChange)

  useLayoutEffect(() => {
    onVisibilityChangeRef.current = onVisibilityChange
  }, [onVisibilityChange])

  // A notification may be suppressed after its data has resolved. Report its
  // actual presence so its parent can avoid rendering an empty date group.
  useLayoutEffect(() => {
    onVisibilityChangeRef.current?.(true)
    return () => onVisibilityChangeRef.current?.(false)
  }, [notificationId])

  const to =
    targetPath || (targetEvent ? toNote(targetEvent.id) : pubkey ? toProfile(pubkey) : undefined)
  const markAsRead = () => markNotificationAsRead(notificationId)

  if (notificationListStyle === NOTIFICATION_LIST_STYLE.COMPACT) {
    return (
      <NavigableCard
        className="bg-card clickable mx-(--card-inset) mt-1 flex cursor-pointer items-center justify-between rounded-lg px-4 py-2"
        to={to}
        onNavigate={markAsRead}
      >
        <div className="flex w-0 flex-1 items-center gap-2">
          {autoLoadProfilePicture && (
            <div className="relative">
              <UserAvatar userId={sender} size="small" />
              <TrustScoreBadge
                pubkey={sender}
                classNames={{
                  container:
                    'absolute inset-0 w-full h-full rounded-full bg-background/60 backdrop-blur-xs flex flex-col justify-center items-center pointer-events-none'
                }}
              />
            </div>
          )}
          {icon}
          {!autoLoadProfilePicture && (
            <Username
              userId={sender}
              className="max-w-32 shrink-0 truncate text-sm font-semibold"
            />
          )}
          {middle}
          {targetEvent && (
            <ContentPreview
              className={cn(
                'w-0 flex-1 truncate',
                unread ? 'font-semibold' : 'text-muted-foreground'
              )}
              event={targetEvent}
            />
          )}
        </div>
        <div className="text-muted-foreground shrink-0">
          <FormattedTimestamp timestamp={sentAt} short />
        </div>
      </NavigableCard>
    )
  }

  const previewIsOwnNote =
    targetIsContext && targetEvent && pubkey === getEventAuthorPubkey(targetEvent)
  const displayDescription =
    targetEvent && !previewIsOwnNote ? (otherNoteDescription ?? description) : description
  const ownNoteAvatar =
    previewIsOwnNote && autoLoadProfilePicture && pubkey ? (
      <div className="shrink-0" role="img" aria-label={t('Your note')} title={t('Your note')}>
        <SimpleUserAvatar userId={pubkey} size="tiny" />
      </div>
    ) : null

  return (
    <NavigableCard
      className="bg-card group mx-(--card-inset) mt-2 flex cursor-pointer items-start gap-2.5 rounded-lg px-4 py-3 shadow-xs"
      to={to}
      onNavigate={markAsRead}
    >
      {autoLoadProfilePicture ? (
        <div className="relative shrink-0">
          <UserAvatar userId={sender} size="normal" />
          <div className="bg-card pointer-events-none absolute -end-1.5 top-6 flex size-5.5 items-center justify-center overflow-hidden rounded-full **:min-w-0! **:text-xs! [&_img]:size-3.5! [&_svg]:size-3.5!">
            {icon}
          </div>
        </div>
      ) : (
        <div className="mt-0.5 shrink-0">{icon}</div>
      )}
      <div className="w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <Username
              userId={sender}
              className="max-w-fit min-w-0 flex-1 truncate font-semibold"
              skeletonClassName="h-4"
            />
            <TrustScoreBadge pubkey={sender} />
            {displayDescription && (
              <div className="text-muted-foreground min-w-0 shrink text-sm">
                {displayDescription}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center">
            {unread && (
              <button
                className="bg-primary hover:ring-primary/20 m-0.5 size-3 shrink-0 rounded-full transition-all hover:ring-4"
                title={t('Mark as read')}
                onClick={(e) => {
                  e.stopPropagation()
                  markNotificationAsRead(notificationId)
                }}
              />
            )}
            <ProfileOptions pubkey={sender} triggerStyle="note-options" />
          </div>
        </div>
        {middle}
        {targetEvent && (
          <div className={cn(targetIsContext && 'flex min-h-6 items-center gap-2 border-s-2 ps-2')}>
            {ownNoteAvatar ??
              (previewIsOwnNote && (
                <span className="text-muted-foreground max-w-[40%] truncate">{t('Your note')}</span>
              ))}
            <ContentPreview
              className={cn(
                targetIsContext
                  ? 'min-w-0 flex-1 truncate'
                  : 'line-clamp-2 [--media-thumbnail-size:3rem]',
                !unread && 'text-muted-foreground'
              )}
              event={targetEvent}
            />
          </div>
        )}
        <FormattedTimestamp timestamp={sentAt} className="text-muted-foreground shrink-0 text-sm" />
        {showStats && targetEvent && <StuffStats stuff={targetEvent} className="mt-1" />}
      </div>
    </NavigableCard>
  )
}

export function NotificationSkeleton() {
  const { notificationListStyle } = useUserPreferences()

  if (notificationListStyle === NOTIFICATION_LIST_STYLE.COMPACT) {
    return (
      <div className="flex h-11 items-center gap-2 px-4 py-2">
        <UserAvatarSkeleton className="h-7 w-7" />
        <Skeleton className="h-6 w-0 flex-1" />
      </div>
    )
  }

  return (
    <div className="flex cursor-pointer items-start gap-2 px-4 py-2">
      <div className="mt-1.5 flex items-center gap-2">
        <Skeleton className="h-6 w-6" />
        <UserAvatarSkeleton className="h-9 w-9" />
      </div>
      <div className="w-0 flex-1">
        <div className="py-1">
          <Skeleton className="h-4 w-16" />
        </div>
        <div className="py-1">
          <Skeleton className="h-4 w-full" />
        </div>
        <div className="py-1">
          <Skeleton className="h-4 w-12" />
        </div>
      </div>
    </div>
  )
}
