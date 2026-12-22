import { BoundedMap } from '@/lib/bounded-map'
import indexedDb from '@/services/indexed-db.service'

type TMediaSize = { width: number; height: number }

const MAX_SIZES = 5_000
const FLUSH_DELAY_MS = 1_000

/**
 * Remembers the size of media whose note doesn't state one, so the next time it is
 * shown its space is reserved before it loads. Sizes may come from a resized variant:
 * rely on the aspect ratio, not on the absolute numbers.
 */
class MediaSizeService {
  private sizes = new BoundedMap<string, TMediaSize>({ maxSize: MAX_SIZES })
  private unsaved = new Map<string, TMediaSize>()
  private flushTimer: ReturnType<typeof setTimeout> | undefined

  async init() {
    const stored = await indexedDb.getMediaSizes(MAX_SIZES)
    for (const { key, value } of stored) {
      if (value && !this.sizes.has(key)) this.sizes.set(key, value)
    }
  }

  get(url: string): TMediaSize | undefined {
    return this.sizes.get(url)
  }

  remember(url: string, { width, height }: TMediaSize) {
    if (!(width > 0 && height > 0) || !/^https?:/i.test(url)) return
    const known = this.sizes.get(url)
    if (known?.width === width && known.height === height) return
    const size = { width, height }
    this.sizes.set(url, size)
    this.unsaved.set(url, size)
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_DELAY_MS)
  }

  private flush() {
    this.flushTimer = undefined
    const entries = Array.from(this.unsaved)
    this.unsaved.clear()
    indexedDb.putMediaSizes(entries).catch((error) => {
      console.warn('Failed to store media sizes:', error)
    })
  }
}

const instance = new MediaSizeService()
export default instance
