import { base64 } from '@scure/base'
import { rgbaToThumbHash } from 'thumbhash'

const THUMBHASH_MAX_SIZE = 100
const POSTER_MAX_SIZE = 1080
const VIDEO_TIMEOUT_MS = 8_000

export type TMediaMeta = { dim?: string; thumbHash?: string; poster?: Blob }

function drawScaled(source: CanvasImageSource, width: number, height: number, maxSize: number) {
  const scale = Math.min(maxSize / width, maxSize / height, 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return { canvas, ctx }
}

function createThumbHash(source: CanvasImageSource, width: number, height: number) {
  try {
    const { canvas, ctx } = drawScaled(source, width, height, THUMBHASH_MAX_SIZE)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return base64.encode(rgbaToThumbHash(canvas.width, canvas.height, pixels.data))
  } catch {
    return undefined
  }
}

function getImageMeta(url: string): Promise<TMediaMeta> {
  return new Promise((resolve) => {
    const img = new window.Image()
    img.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = img
      resolve({ dim: `${width}x${height}`, thumbHash: createThumbHash(img, width, height) })
    }
    img.onerror = () => resolve({})
    img.src = url
  })
}

function getVideoMeta(url: string): Promise<TMediaMeta> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const meta: TMediaMeta = {}
    const finish = () => {
      clearTimeout(timer)
      video.onloadedmetadata = null
      video.onseeked = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve(meta)
    }
    // Some codecs report their size but never deliver a frame.
    const timer = setTimeout(finish, VIDEO_TIMEOUT_MS)

    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = finish
    video.onloadedmetadata = () => {
      const { videoWidth: width, videoHeight: height, duration } = video
      if (!width || !height) {
        finish()
        return
      }
      meta.dim = `${width}x${height}`
      video.onseeked = () => {
        meta.thumbHash = createThumbHash(video, width, height)
        try {
          drawScaled(video, width, height, POSTER_MAX_SIZE).canvas.toBlob(
            (blob) => {
              meta.poster = blob ?? undefined
              finish()
            },
            'image/jpeg',
            0.8
          )
        } catch {
          finish()
        }
      }
      // The very first frame is often black.
      video.currentTime = Number.isFinite(duration) ? Math.min(1, duration / 10) : 0.1
    }
    video.src = url
  })
}

/**
 * Read display metadata for a local media file before upload: dimensions and a
 * base64 thumbhash, plus a poster frame for videos. Never throws — files that
 * can't be decoded yield an empty result.
 */
export async function getMediaMeta(file: File): Promise<TMediaMeta> {
  const isImage = file.type.startsWith('image/')
  if (!isImage && !file.type.startsWith('video/')) return {}
  let url: string | undefined
  try {
    url = URL.createObjectURL(file)
    return await (isImage ? getImageMeta(url) : getVideoMeta(url))
  } catch {
    // Non-browser environments may lack Image/createObjectURL; metadata is
    // best-effort and must never break an upload.
    return {}
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}
