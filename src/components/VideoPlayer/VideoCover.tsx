import { TImetaInfo } from '@/types'
import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Image, { MediaPlaceholder } from '../Image'
import { getContentResizeWidth } from '@/lib/image-variant'

/** Poster and play button shown over a video until it first plays. */
export default function VideoCover({
  imeta,
  pubkey,
  hasFrame,
  onPlay
}: {
  imeta?: TImetaInfo
  pubkey?: string
  /** The video itself already shows a frame, so no blurred stand-in is needed. */
  hasFrame: boolean
  onPlay: () => void
}) {
  const { t } = useTranslation()

  return (
    <button
      type="button"
      aria-label={imeta?.alt ? `${t('Play video')}: ${imeta.alt}` : t('Play video')}
      className="group/cover focus-visible:outline-primary absolute inset-0 flex cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2"
      onClick={(event) => {
        event.stopPropagation()
        onPlay()
      }}
    >
      {imeta?.poster ? (
        <Image
          image={{
            url: imeta.poster,
            pubkey,
            thumbHash: imeta.thumbHash,
            blurHash: imeta.blurHash
          }}
          alt=""
          hideIfError
          resizeWidth={getContentResizeWidth(imeta.poster)}
          className="h-full w-full object-contain"
          classNames={{ wrapper: 'absolute inset-0 rounded-none', skeleton: 'rounded-none' }}
        />
      ) : (
        !hasFrame && (
          <MediaPlaceholder
            thumbHash={imeta?.thumbHash}
            blurHash={imeta?.blurHash}
            className="absolute inset-0 h-full w-full rounded-none"
          />
        )
      )}
      <span className="relative z-20 flex size-14 items-center justify-center rounded-full bg-black/60 text-white transition-transform group-hover/cover:scale-105">
        <Play className="ms-1 size-6 fill-current" />
      </span>
    </button>
  )
}
