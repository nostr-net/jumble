import { LINK_PREVIEW_SERVER } from '@/constants'
import { BoundedMap } from '@/lib/bounded-map'
import { proxyFetch } from '@/lib/proxy-fetch'
import indexedDb from '@/services/indexed-db.service'
import { TWebMetadata } from '@/types'
import DataLoader from 'dataloader'

const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000

class WebService {
  static instance: WebService

  private webMetadataDataLoader = new DataLoader<string, TWebMetadata>(
    async (keys) => {
      return await Promise.all(keys.map((url) => this.fetchOne(url)))
    },
    {
      maxBatchSize: 1,
      cacheMap: new BoundedMap<string, Promise<TWebMetadata>>({ maxSize: 1_000 })
    }
  )

  constructor() {
    if (!WebService.instance) {
      WebService.instance = this
    }
    return WebService.instance
  }

  async fetchWebMetadata(url: string) {
    return await this.webMetadataDataLoader.load(url)
  }

  private async fetchOne(url: string): Promise<TWebMetadata> {
    const stored = await indexedDb.getWebMetadata(url).catch(() => undefined)
    if (stored?.value && Date.now() - stored.addedAt < REFRESH_AFTER_MS) return stored.value

    const metadata = await this.requestOne(url)
    // Failures aren't stored, so the next session tries them again.
    if (!metadata.title && !metadata.image) return stored?.value ?? metadata
    indexedDb.putWebMetadata(url, metadata).catch((error) => {
      console.warn('Failed to store link preview:', error)
    })
    return metadata
  }

  private async requestOne(url: string): Promise<TWebMetadata> {
    try {
      const res = await proxyFetch(`${LINK_PREVIEW_SERVER}/?url=${encodeURIComponent(url)}`, {
        headers: { accept: 'application/json' }
      })
      if (!res.ok) return {}

      const data = JSON.parse(res.body) as Partial<Record<string, string | null>>

      return {
        title: data.title,
        description: data.description,
        image: data.image
      }
    } catch {
      return {}
    }
  }
}

const instance = new WebService()

export default instance
