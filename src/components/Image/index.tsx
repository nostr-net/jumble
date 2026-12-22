import { Skeleton } from '@/components/ui/skeleton'
import { useBlossomUrl } from '@/hooks/useBlossomUrl'
import { getResizedImageUrl } from '@/lib/image-variant'
import { cn } from '@/lib/utils'
import mediaSize from '@/services/media-size.service'
import { TImetaInfo } from '@/types'
import { decode } from 'blurhash'
import { ImageOff } from 'lucide-react'
import { HTMLAttributes, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { thumbHashToDataURL } from 'thumbhash'
import { ImageSize, isSmallInlineImage, isValidImageSize, shouldFillImageRow } from './display-size'

type ImageProps = HTMLAttributes<HTMLDivElement> & {
  classNames?: {
    wrapper?: string
    errorPlaceholder?: string
    skeleton?: string
  }
  image: TImetaInfo
  alt?: string
  hideIfError?: boolean
  errorPlaceholder?: React.ReactNode
  onImageLoad?: (url: string, img: HTMLImageElement) => void
  upscaleSmall?: boolean
  fillNearRow?: boolean
  loading?: 'eager' | 'lazy'
  /**
   * When set, hosts with documented resize support are asked for a variant
   * this wide instead of the original. Falls back to the original URL once
   * if the resized variant fails to load.
   */
  resizeWidth?: number
}

export default function Image(props: ImageProps) {
  // Reset loading state by source without a passive effect that can overwrite
  // an already-fired load event for cached images.
  return <ImageContent key={props.image.url} {...props} />
}

function ImageContent({
  image: { url, blurHash, thumbHash, pubkey, dim, alt: imageAlt },
  alt = imageAlt,
  className = '',
  classNames = {},
  hideIfError = false,
  errorPlaceholder = <ImageOff />,
  onImageLoad,
  upscaleSmall = false,
  fillNearRow = false,
  loading = 'lazy',
  resizeWidth,
  ...props
}: ImageProps) {
  const {
    url: imageUrl,
    error: hasError,
    handleError,
    markSuccess,
    markVariantSuccess
  } = useBlossomUrl(url, pubkey)
  const [failedResizeUrl, setFailedResizeUrl] = useState<string | null>(null)
  const resizedUrl = useMemo(
    () => (imageUrl && resizeWidth ? getResizedImageUrl(imageUrl, resizeWidth) : imageUrl),
    [imageUrl, resizeWidth]
  )
  const useResizedUrl = !!resizedUrl && resizedUrl !== imageUrl && failedResizeUrl !== resizedUrl
  const displayUrl = useResizedUrl ? resizedUrl : imageUrl
  const [isLoaded, setIsLoaded] = useState(false)
  const [displaySkeleton, setDisplaySkeleton] = useState(true)
  const [loadedSize, setLoadedSize] = useState<(ImageSize & { url: string }) | null>(null)
  const [rememberedSize] = useState(() => mediaSize.get(url))
  const statedSize = isValidImageSize(dim) ? dim : undefined
  const size = statedSize ?? (loadedSize?.url === url ? loadedSize : rememberedSize)
  const small = upscaleSmall && isSmallInlineImage(size)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [rowWidth, setRowWidth] = useState(0)
  const fillRow = fillNearRow && shouldFillImageRow(size, rowWidth)
  // A variant is narrower than its original, so lay it out like the original instead
  // of by its own width. One that was scaled down stands for an image that fills the row.
  const fitVariant = upscaleSmall && useResizedUrl && !!size && !small && !fillRow
  const variantMaxWidth = statedSize ? `${statedSize.width}px, ` : ''
  const sizeDisplay = small || fillRow || fitVariant
  const imgRef = useRef<HTMLImageElement>(null)

  // A cached image is ready before the first paint; show it without the placeholder.
  useLayoutEffect(() => {
    const img = imgRef.current
    if (!img?.complete || !img.naturalWidth) return
    setLoadedSize({ url, width: img.naturalWidth, height: img.naturalHeight })
    setIsLoaded(true)
    setDisplaySkeleton(false)
  }, [url])

  useEffect(() => {
    const parent = wrapperRef.current?.parentElement
    if (!fillNearRow || !parent) return
    const observer = new ResizeObserver(([entry]) => setRowWidth(entry.contentRect.width))
    observer.observe(parent)
    return () => observer.disconnect()
  }, [fillNearRow])

  if (hideIfError && hasError) return null

  const isLoading = !isLoaded && !hasError

  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget
    const naturalSize = { width: img.naturalWidth, height: img.naturalHeight }
    setLoadedSize({ url, ...naturalSize })
    if (!statedSize) mediaSize.remember(url, naturalSize)
    setIsLoaded(true)
    setTimeout(() => setDisplaySkeleton(false), 600)
    if (useResizedUrl) markVariantSuccess()
    else markSuccess()
    if (imageUrl) onImageLoad?.(imageUrl, img)
  }

  const handleImgError = () => {
    if (useResizedUrl && resizedUrl) {
      // Resize support can be partial; retry once with the unresized URL
      // before falling back to the blossom mirror chain.
      setFailedResizeUrl(resizedUrl)
      return
    }
    handleError()
  }

  return (
    <div
      {...props}
      ref={wrapperRef}
      className={cn(
        'relative overflow-hidden rounded-xl',
        classNames.wrapper,
        sizeDisplay && 'w-full max-w-full [--image-max-height:80vh] sm:[--image-max-height:50vh]',
        small && !fillRow && 'max-w-[480px]'
      )}
      style={
        sizeDisplay && size
          ? {
              ...props.style,
              width: `min(${fillRow ? '' : fitVariant ? variantMaxWidth : '480px, '}100%, calc(var(--image-max-height) * ${size.width / size.height}))`
            }
          : props.style
      }
    >
      {/* Spacer: transparent image to maintain dimensions when image is loading */}
      {isLoading && size && (
        <img
          src={`data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size.width}' height='${size.height}'%3E%3C/svg%3E`}
          className={cn(
            'pointer-events-none h-full w-full object-cover transition-opacity',
            className,
            sizeDisplay && 'h-auto'
          )}
          alt=""
        />
      )}
      {displaySkeleton && (
        <div className="absolute inset-0 z-10">
          {thumbHash || blurHash ? (
            <MediaPlaceholder
              thumbHash={thumbHash}
              blurHash={blurHash}
              className={cn(
                'h-full w-full transition-opacity',
                isLoading ? 'opacity-100' : 'opacity-0'
              )}
            />
          ) : (
            <Skeleton
              className={cn(
                'h-full w-full transition-opacity',
                isLoading ? 'opacity-100' : 'opacity-0',
                classNames.skeleton
              )}
            />
          )}
        </div>
      )}
      {!hasError && (
        <img
          ref={imgRef}
          src={displayUrl}
          alt={alt}
          decoding="async"
          loading={loading}
          draggable={false}
          {...props}
          role={undefined}
          tabIndex={undefined}
          onLoad={handleLoad}
          onError={handleImgError}
          className={cn(
            'pointer-events-none h-full w-full object-cover transition-opacity',
            isLoading ? 'absolute inset-0 opacity-0' : '',
            className,
            sizeDisplay && 'h-auto'
          )}
        />
      )}
      {hasError &&
        (typeof errorPlaceholder === 'string' ? (
          <img
            src={errorPlaceholder}
            alt={alt}
            decoding="async"
            loading="lazy"
            className={cn('h-full w-full object-cover transition-opacity', className)}
          />
        ) : (
          <div
            className={cn(
              'bg-muted flex h-full w-full flex-col items-center justify-center object-cover',
              className,
              classNames.errorPlaceholder
            )}
          >
            {errorPlaceholder}
          </div>
        ))}
    </div>
  )
}

/** Blurred stand-in for media that hasn't loaded; renders nothing without a hash. */
export function MediaPlaceholder({
  thumbHash,
  blurHash,
  className
}: {
  thumbHash?: Uint8Array
  blurHash?: string
  className?: string
}) {
  if (thumbHash) return <ThumbHashPlaceholder thumbHash={thumbHash} className={className} />
  if (blurHash) return <BlurHashCanvas blurHash={blurHash} className={className} />
  return null
}

const blurHashWidth = 32
const blurHashHeight = 32
function BlurHashCanvas({ blurHash, className = '' }: { blurHash: string; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const pixels = useMemo(() => {
    if (!blurHash) return null
    try {
      return decode(blurHash, blurHashWidth, blurHashHeight)
    } catch (error) {
      console.warn('Failed to decode blurhash:', error)
      return null
    }
  }, [blurHash])

  useEffect(() => {
    if (!pixels || !canvasRef.current) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const imageData = ctx.createImageData(blurHashWidth, blurHashHeight)
    imageData.data.set(pixels)
    ctx.putImageData(imageData, 0, 0)
  }, [pixels])

  if (!blurHash) return null

  return (
    <canvas
      ref={canvasRef}
      width={blurHashWidth}
      height={blurHashHeight}
      className={cn('h-full w-full rounded-xl object-cover', className)}
      style={{
        imageRendering: 'auto',
        filter: 'blur(0.5px)'
      }}
    />
  )
}

function ThumbHashPlaceholder({
  thumbHash,
  className = ''
}: {
  thumbHash: Uint8Array
  className?: string
}) {
  const dataUrl = useMemo(() => {
    if (!thumbHash) return null
    try {
      return thumbHashToDataURL(thumbHash)
    } catch (error) {
      console.warn('failed to decode thumbhash:', error)
      return null
    }
  }, [thumbHash])

  if (!dataUrl) return null

  return (
    <div
      className={cn('h-full w-full rounded-lg object-cover', className)}
      style={{
        backgroundImage: `url(${dataUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        filter: 'blur(1px)'
      }}
    />
  )
}
