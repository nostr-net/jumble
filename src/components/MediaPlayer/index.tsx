import { getMediaKind } from '@/lib/media-kind'
import { cn } from '@/lib/utils'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import blossomService from '@/services/blossom.service'
import mediaSize from '@/services/media-size.service'
import { TImetaInfo } from '@/types'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import AudioPlayer from '../AudioPlayer'
import VideoPlayer from '../VideoPlayer'
import ExternalLink from '../ExternalLink'
import { MediaPlaceholder } from '../Image'
import { getVideoDisplayStyle, VideoSize } from '../VideoPlayer/display-size'

type MediaInfo = { type: 'video'; dim?: VideoSize } | { type: 'audio' }

function probeMediaType(url: string): Promise<MediaInfo | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.src = url
    video.preload = 'metadata'

    const cleanup = () => {
      video.onloadedmetadata = null
      video.onerror = null
      video.src = ''
    }

    video.onloadedmetadata = () => {
      const info: MediaInfo =
        video.videoWidth > 0 && video.videoHeight > 0
          ? { type: 'video', dim: { width: video.videoWidth, height: video.videoHeight } }
          : { type: 'audio' }
      cleanup()
      resolve(info)
    }
    video.onerror = () => {
      cleanup()
      resolve(null)
    }
  })
}

export default function MediaPlayer({
  src,
  pubkey,
  className,
  mustLoad = false,
  imeta
}: {
  src: string
  pubkey?: string
  className?: string
  mustLoad?: boolean
  imeta?: TImetaInfo
}) {
  const { t } = useTranslation()
  const { autoLoadMedia } = useContentPolicy()
  const [display, setDisplay] = useState(autoLoadMedia)
  const [detectedMedia, setDetectedMedia] = useState<{
    src: string
    pubkey?: string
    info: MediaInfo
  } | null>(null)
  const mediaInfo =
    detectedMedia?.src === src && detectedMedia.pubkey === pubkey ? detectedMedia.info : null
  const [rememberedSize] = useState(() => mediaSize.get(src))
  const dim = imeta?.dim ?? rememberedSize
  const mimeType = imeta?.mimeType
  const [error, setError] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const [nearViewport, setNearViewport] = useState(false)

  useEffect(() => {
    if (autoLoadMedia) {
      setDisplay(true)
    } else {
      setDisplay(false)
    }
  }, [autoLoadMedia])

  useEffect(() => {
    if (nearViewport || (!mustLoad && !display)) return
    const element = rootRef.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') {
      setNearViewport(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setNearViewport(true)
        observer.disconnect()
      },
      { rootMargin: '400px 0px' }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [nearViewport, display, mustLoad])

  useEffect(() => {
    if (!mustLoad && !display) {
      setDetectedMedia(null)
      return
    }
    if (!src) {
      setDetectedMedia(null)
      return
    }
    // Players and probes fetch the media's metadata, so wait until the player is
    // close to the viewport; the placeholder below reserves its footprint.
    if (!nearViewport) return

    let cancelled = false
    setError(false)

    const detect = async () => {
      // Only probe files whose type isn't known; probing loads their metadata twice.
      const kind = getMediaKind(src, mimeType)
      if (kind) {
        setDetectedMedia({ src, pubkey, info: { type: kind } })
        return
      }

      let probeUrl = pubkey ? await blossomService.getValidUrl(src, pubkey) : src
      if (cancelled) return

      while (!cancelled) {
        const info = await probeMediaType(probeUrl)
        if (cancelled) return
        if (info) {
          setDetectedMedia({ src, pubkey, info })
          blossomService.markAsSuccess(src, probeUrl)
          return
        }
        const nextUrl = pubkey ? await blossomService.tryNextUrl(src) : null
        if (cancelled) return
        if (!nextUrl) {
          setError(true)
          return
        }
        probeUrl = nextUrl
      }
    }

    detect()

    return () => {
      cancelled = true
    }
  }, [src, pubkey, mimeType, display, mustLoad, nearViewport])

  if (error) {
    return <ExternalLink url={src} />
  }

  if (!mustLoad && !display) {
    return (
      <div
        className="text-primary w-fit cursor-pointer truncate hover:underline"
        onClick={(e) => {
          e.stopPropagation()
          setDisplay(true)
        }}
      >
        [{t('Click to load media')}]
      </div>
    )
  }

  if (!mediaInfo) {
    return (
      <div
        ref={rootRef}
        className={cn('bg-muted block overflow-hidden rounded-xl border', className)}
        style={getVideoDisplayStyle(dim)}
      >
        <MediaPlaceholder thumbHash={imeta?.thumbHash} blurHash={imeta?.blurHash} />
      </div>
    )
  }

  if (mediaInfo.type === 'video') {
    return (
      <VideoPlayer
        key={src}
        src={src}
        pubkey={pubkey}
        className={className}
        dim={mediaInfo.dim ?? dim}
        imeta={imeta}
        onAudioOnly={() => setDetectedMedia({ src, pubkey, info: { type: 'audio' } })}
      />
    )
  }

  return <AudioPlayer src={src} pubkey={pubkey} className={className} />
}
