import { ExtendedKind } from '@/constants'
import { getImetaInfosFromEvent } from '@/lib/event'
import { getVideoMetadataFromEvent } from '@/lib/event-metadata'
import { cn } from '@/lib/utils'
import { Event } from 'nostr-tools'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import MediaThumbnails, { useCanPreviewMedia } from './MediaThumbnails'

export default function VideoNotePreview({
  event,
  className
}: {
  event: Event
  className?: string
}) {
  const { t } = useTranslation()
  const canPreviewMedia = useCanPreviewMedia(event)
  // Several entries are usually the same video in different qualities.
  const video = useMemo(() => getImetaInfosFromEvent(event)[0], [event])
  const isAddressable =
    event.kind === ExtendedKind.ADDRESSABLE_NORMAL_VIDEO ||
    event.kind === ExtendedKind.ADDRESSABLE_SHORT_VIDEO
  const metadata = useMemo(
    () => (isAddressable ? getVideoMetadataFromEvent(event) : null),
    [event, isAddressable]
  )

  return (
    <div className={cn('pointer-events-none', className)}>
      {canPreviewMedia && video ? (
        <MediaThumbnails items={[video]} kind="video" />
      ) : (
        `[${t('Media')}] `
      )}
      <span className="pe-0.5 italic">{metadata?.title || event.content}</span>
    </div>
  )
}
