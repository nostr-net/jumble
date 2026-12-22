import { getImetaInfosFromEvent } from '@/lib/event'
import { cn } from '@/lib/utils'
import { Event } from 'nostr-tools'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import MediaThumbnails, { useCanPreviewMedia } from './MediaThumbnails'

export default function PictureNotePreview({
  event,
  className
}: {
  event: Event
  className?: string
}) {
  const { t } = useTranslation()
  const canPreviewMedia = useCanPreviewMedia(event)
  const images = useMemo(() => getImetaInfosFromEvent(event), [event])

  return (
    <div className={cn('pointer-events-none', className)}>
      {canPreviewMedia && images.length > 0 ? (
        <MediaThumbnails items={images} kind="image" />
      ) : (
        `[${t('Image')}] `
      )}
      <span className="pe-0.5 italic">{event.content}</span>
    </div>
  )
}
