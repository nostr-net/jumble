import { useImageSave } from '@/hooks/useImageSave'
import { getContentResizeWidth } from '@/lib/image-variant'
import { randomString } from '@/lib/random'
import { cn } from '@/lib/utils'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { useNotePreview } from '@/providers/NotePreviewProvider'
import blossomService from '@/services/blossom.service'
import modalManager from '@/services/modal-manager.service'
import { TImetaInfo } from '@/types'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { SlideImage } from 'yet-another-react-lightbox'
import Download from 'yet-another-react-lightbox/plugins/download'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import Image from '../Image'
import Lightbox from '../Lightbox'
import ImageStrip from './ImageStrip'

// The lightbox shows neighbouring slides while swiping.
const PRELOADED_NEIGHBOURS = 2

/** Finds a working URL for a full-size image by loading it. */
function loadSlide({ url, pubkey, dim }: TImetaInfo): Promise<SlideImage> {
  return new Promise((resolve) => {
    const img = new window.Image()
    let validUrl = url
    img.onload = () => {
      blossomService.markAsSuccess(url, validUrl)
      resolve({
        src: validUrl,
        width: dim?.width ?? img.naturalWidth,
        height: dim?.height ?? img.naturalHeight
      })
    }
    img.onerror = () => {
      blossomService.tryNextUrl(url).then((nextUrl) => {
        resolve({ src: nextUrl ?? url, ...dim })
      })
    }
    if (pubkey) {
      blossomService
        .getValidUrl(url, pubkey)
        .then((u) => {
          validUrl = u
          img.src = validUrl
        })
        .catch(() => {
          resolve({ src: url, ...dim })
        })
    } else {
      img.src = url
    }
  })
}

export default function ImageGallery({
  className,
  images,
  start = 0,
  end = images.length,
  mustLoad = false,
  enableLightbox: lightboxPreference = true
}: {
  className?: string
  images: TImetaInfo[]
  start?: number
  end?: number
  mustLoad?: boolean
  enableLightbox?: boolean
}) {
  const id = useMemo(() => `image-gallery-${randomString()}`, [])
  const { t } = useTranslation()
  const preview = useNotePreview()
  const enableLightbox = lightboxPreference && !preview
  const { autoLoadMedia } = useContentPolicy()
  const [index, setIndex] = useState(-1)
  const [revealed, setRevealed] = useState(false)
  const shouldLoad = mustLoad || autoLoadMedia || revealed
  const isOpen = index >= 0
  const [loadedSlides, setLoadedSlides] = useState<Record<string, SlideImage>>({})
  const slides = useMemo<SlideImage[]>(
    () =>
      images.map(
        ({ url, pubkey, dim }) =>
          loadedSlides[url] ?? {
            src: isOpen && pubkey ? blossomService.peekValidUrl(url, pubkey) : url,
            ...dim
          }
      ),
    [images, loadedSlides, isOpen]
  )
  const saveLightboxImage = useImageSave(slides[index]?.src, index >= 0)
  useEffect(() => {
    if (index >= 0) {
      modalManager.register(id, () => {
        setIndex(-1)
      })
    } else {
      modalManager.unregister(id)
    }
  }, [index])

  // The feed shows resized pictures; originals are only fetched once the lightbox opens.
  useEffect(() => {
    if (index < 0) return
    let cancelled = false
    images
      .slice(Math.max(0, index - PRELOADED_NEIGHBOURS), index + PRELOADED_NEIGHBOURS + 1)
      .filter(({ url }) => !loadedSlides[url])
      .forEach((image) => {
        loadSlide(image).then((slide) => {
          if (cancelled) return
          setLoadedSlides((previous) =>
            previous[image.url] ? previous : { ...previous, [image.url]: slide }
          )
        })
      })
    return () => {
      cancelled = true
    }
  }, [images, index])

  const handlePhotoClick = (event: React.MouseEvent, current: number) => {
    event.preventDefault()
    if (enableLightbox) setIndex(start + current)
  }

  const displayImages = images.slice(start, end)

  if (!shouldLoad) {
    return (
      <button
        type="button"
        className={cn('text-primary w-fit cursor-pointer truncate hover:underline', className)}
        onClick={() => setRevealed(true)}
      >
        [{t('Click to load image')}]
      </button>
    )
  }

  let imageContent: ReactNode | null = null
  if (displayImages.length === 1) {
    imageContent = (
      <Image
        key={0}
        className="max-h-[80vh] object-contain sm:max-h-[50vh]"
        classNames={{
          errorPlaceholder: 'aspect-square h-[30vh]',
          wrapper: cn('w-fit max-w-full border', enableLightbox && 'cursor-zoom-in')
        }}
        image={displayImages[0]}
        resizeWidth={getContentResizeWidth(displayImages[0].url)}
        upscaleSmall
        fillNearRow
        role={enableLightbox ? 'button' : undefined}
        tabIndex={enableLightbox ? 0 : undefined}
        aria-label={
          enableLightbox
            ? [t('Open image'), displayImages[0].alt].filter(Boolean).join(': ')
            : undefined
        }
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            event.currentTarget.click()
          }
        }}
        onClick={(e) => handlePhotoClick(e, 0)}
      />
    )
  } else if (displayImages.length > 1) {
    imageContent = (
      <ImageStrip
        images={displayImages}
        onPhotoClick={enableLightbox ? handlePhotoClick : undefined}
      />
    )
  }

  return (
    <div className={cn('w-full', className)}>
      {imageContent}
      {index >= 0 &&
        createPortal(
          <div onClick={(e) => e.stopPropagation()}>
            <Lightbox
              upscaleSmall
              index={index}
              slides={slides}
              plugins={[Download, Zoom]}
              labels={{ Download: t('Save') }}
              download={{
                download: ({ saveAs }) => saveLightboxImage(saveAs)
              }}
              on={{ view: ({ index }) => setIndex(index) }}
              open={index >= 0}
              close={() => setIndex(-1)}
              controller={{
                closeOnBackdropClick: true,
                closeOnPullUp: true,
                closeOnPullDown: true
              }}
              styles={{
                toolbar: { paddingTop: '2.25rem' }
              }}
            />
          </div>,
          document.body
        )}
    </div>
  )
}
