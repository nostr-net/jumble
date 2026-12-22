import { isNsfwEvent } from '@/lib/event'
import { NSFW_DISPLAY_POLICY } from '@/constants'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { TImetaInfo } from '@/types'
import { ImageOff, Play } from 'lucide-react'
import { Event } from 'nostr-tools'
import { useTranslation } from 'react-i18next'
import Image, { MediaPlaceholder } from '../Image'

const MAX_THUMBNAILS = 3
const THUMBNAIL_WIDTH = 240

/** Whether media of this event may be loaded without the user asking for it. */
export function useCanPreviewMedia(event?: Event) {
  const { autoLoadMedia, nsfwDisplayPolicy } = useContentPolicy()
  return (
    !!event &&
    autoLoadMedia &&
    (nsfwDisplayPolicy === NSFW_DISPLAY_POLICY.SHOW || !isNsfwEvent(event))
  )
}

/**
 * Small inline pictures for one-line previews. Set `--media-thumbnail-size` on an
 * ancestor to make them larger than a line of text.
 */
export default function MediaThumbnails({
  items,
  kind
}: {
  items: TImetaInfo[]
  kind: 'image' | 'video'
}) {
  const { t } = useTranslation()
  const hiddenCount = items.length - MAX_THUMBNAILS

  return (
    <>
      {items.slice(0, MAX_THUMBNAILS).map((item, index) => {
        const pictureUrl = kind === 'video' ? item.poster : item.url
        return (
          <span
            key={`${item.url}-${index}`}
            role="img"
            aria-label={item.alt || t(kind === 'video' ? 'Media' : 'Image')}
            className="bg-muted-foreground/20 relative me-1 inline-block size-[var(--media-thumbnail-size,1.125rem)] overflow-hidden rounded-sm align-text-bottom"
          >
            {pictureUrl ? (
              <Image
                image={{ ...item, url: pictureUrl, dim: undefined }}
                alt=""
                resizeWidth={THUMBNAIL_WIDTH}
                className="h-full w-full object-cover"
                classNames={{
                  wrapper: 'h-full w-full rounded-none',
                  skeleton: 'rounded-none'
                }}
                errorPlaceholder={<ImageOff className="size-3/5 opacity-60" />}
              />
            ) : (
              <MediaPlaceholder
                thumbHash={item.thumbHash}
                blurHash={item.blurHash}
                className="h-full w-full rounded-none"
              />
            )}
            {kind === 'video' && (
              <span className="absolute inset-0 z-20 flex items-center justify-center bg-black/30">
                <Play className="size-3/5 max-h-5 max-w-5 fill-white text-white" />
              </span>
            )}
          </span>
        )
      })}
      {hiddenCount > 0 && <span className="me-1">+{hiddenCount}</span>}
    </>
  )
}
