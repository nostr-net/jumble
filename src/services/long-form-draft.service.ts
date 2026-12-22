import { StorageKey } from '@/constants'
import { createLongFormDraftFromEvent } from '@/lib/long-form-article'
import { randomString } from '@/lib/random'
import { TLongFormDraft } from '@/types/long-form-draft'
import type { Event as NostrEvent } from 'nostr-tools'

type TStoredDraftMap = Record<string, TLongFormDraft[] | TLongFormDraft>
type TDraftMap = Record<string, TLongFormDraft[]>

class LongFormDraftService extends EventTarget {
  private publishing = new Set<string>()

  reserveForPublish(pubkey: string, identifier: string): (() => void) | undefined {
    const key = JSON.stringify([pubkey, identifier])
    if (this.publishing.has(key)) return
    this.publishing.add(key)
    this.dispatchEvent(new Event('publish-change'))
    return () => {
      if (this.publishing.delete(key)) this.dispatchEvent(new Event('publish-change'))
    }
  }

  isPublishing(pubkey: string, identifier: string): boolean {
    return this.publishing.has(JSON.stringify([pubkey, identifier]))
  }

  startEditing(event: NostrEvent): TLongFormDraft {
    const articleDraft = createLongFormDraftFromEvent(event)
    const savedDraft = this.get(event.pubkey, articleDraft.identifier)
    if (savedDraft?.sourceEventId === event.id) {
      return { ...savedDraft, originalContent: event.content }
    }

    if (savedDraft) {
      // Preserve edits from an older (or unknown) version as a separate draft,
      // rather than silently applying them to the article currently displayed.
      this.saveCopy(event.pubkey, savedDraft)
    }
    this.save(event.pubkey, articleDraft)
    return articleDraft
  }

  list(pubkey: string): TLongFormDraft[] {
    return (this.read()[pubkey] ?? []).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  get(pubkey: string, identifier: string): TLongFormDraft | undefined {
    return this.read()[pubkey]?.find((draft) => draft.identifier === identifier)
  }

  /** Identifies the stored version of a draft; undefined when there is none. */
  getRevision(pubkey: string, identifier: string): string | undefined {
    return JSON.stringify(this.get(pubkey, identifier))
  }

  /** Notifies about draft changes made by any editor, including other tabs. */
  onChange(listener: () => void): () => void {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === StorageKey.LONG_FORM_DRAFT_MAP) listener()
    }
    this.addEventListener('draft-change', listener)
    window.addEventListener('storage', handleStorage)
    return () => {
      this.removeEventListener('draft-change', listener)
      window.removeEventListener('storage', handleStorage)
    }
  }

  /** Keeps edits as a new draft, detached from any published article. */
  saveCopy(pubkey: string, draft: TLongFormDraft): TLongFormDraft {
    const now = Date.now()
    const copy: TLongFormDraft = {
      ...draft,
      identifier: randomString(16),
      createdAt: now,
      updatedAt: now,
      publishedAt: undefined,
      originalTags: undefined,
      originalContent: undefined,
      sourceEventId: undefined
    }
    this.save(pubkey, copy)
    return copy
  }

  save(pubkey: string, draft: TLongFormDraft) {
    try {
      const drafts = this.read()
      const accountDrafts = drafts[pubkey] ?? []
      const index = accountDrafts.findIndex((item) => item.identifier === draft.identifier)
      drafts[pubkey] =
        index === -1
          ? [draft, ...accountDrafts]
          : accountDrafts.map((item, itemIndex) => (itemIndex === index ? draft : item))
      this.write(drafts)
    } catch (error) {
      console.error('Failed to save long-form draft', error)
    }
  }

  delete(pubkey: string, identifier: string) {
    try {
      const drafts = this.read()
      const remaining = (drafts[pubkey] ?? []).filter((draft) => draft.identifier !== identifier)
      if (remaining.length) drafts[pubkey] = remaining
      else delete drafts[pubkey]
      this.write(drafts)
    } catch (error) {
      console.error('Failed to delete long-form draft', error)
    }
  }

  private read(): TDraftMap {
    try {
      const stored = JSON.parse(
        window.localStorage.getItem(StorageKey.LONG_FORM_DRAFT_MAP) ?? '{}'
      ) as TStoredDraftMap
      const shouldMigrate = Object.values(stored).some((value) => !Array.isArray(value))
      const drafts = Object.fromEntries(
        Object.entries(stored).flatMap(([pubkey, value]) => {
          const drafts = (Array.isArray(value) ? value : [value]).filter(isLongFormDraft)
          return drafts.length ? [[pubkey, drafts]] : []
        })
      )
      if (shouldMigrate) this.write(drafts)
      return drafts
    } catch {
      return {}
    }
  }

  private write(drafts: TDraftMap) {
    window.localStorage.setItem(StorageKey.LONG_FORM_DRAFT_MAP, JSON.stringify(drafts))
    this.dispatchEvent(new Event('draft-change'))
  }
}

const longFormDraftService = new LongFormDraftService()
export default longFormDraftService

/**
 * One editor's view of the stored draft it has open. Several editors can show the
 * same draft, so an editor only writes its own edits, and only on top of the
 * version it started from.
 */
export class LongFormDraftSession {
  private pubkey?: string
  private synced?: TLongFormDraft
  private revision?: string

  /** Call whenever the editor switches to a draft as it is currently stored. */
  open(pubkey: string, draft: TLongFormDraft) {
    this.pubkey = pubkey
    this.synced = draft
    this.revision = longFormDraftService.getRevision(pubkey, draft.identifier)
  }

  /**
   * Stores the editor's draft if it was edited, or removes it if it was emptied.
   * When another editor changed the stored draft in the meantime, the edits are
   * kept as a separate draft instead, which is returned for the editor to show.
   */
  persist(pubkey: string, draft: TLongFormDraft): TLongFormDraft | undefined {
    if (this.synced === draft) return
    const hasContent = Boolean(
      draft.title.trim() ||
      draft.summary.trim() ||
      draft.image.trim() ||
      draft.tags.length ||
      draft.content.trim()
    )
    const isCurrent =
      this.pubkey === pubkey &&
      this.synced?.identifier === draft.identifier &&
      this.revision === longFormDraftService.getRevision(pubkey, draft.identifier)
    if (!isCurrent) {
      if (!hasContent) return
      const copy = longFormDraftService.saveCopy(pubkey, draft)
      this.open(pubkey, copy)
      return copy
    }
    if (hasContent) {
      longFormDraftService.save(pubkey, { ...draft, updatedAt: Date.now() })
      // Storage can be full; the edits stay unsaved so a later attempt retries them.
      if (longFormDraftService.getRevision(pubkey, draft.identifier) === this.revision) return
    } else if (this.revision !== undefined) {
      longFormDraftService.delete(pubkey, draft.identifier)
    }
    this.open(pubkey, draft)
  }

  /** The newer stored version, if another editor saved one and this one has no edits. */
  pull(pubkey: string, draft: TLongFormDraft): TLongFormDraft | undefined {
    if (this.pubkey !== pubkey || this.synced !== draft) return
    const stored = longFormDraftService.get(pubkey, draft.identifier)
    if (!stored || JSON.stringify(stored) === this.revision) return
    this.open(pubkey, stored)
    return stored
  }
}

function isLongFormDraft(value: unknown): value is TLongFormDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<TLongFormDraft>
  return (
    typeof draft.identifier === 'string' &&
    typeof draft.title === 'string' &&
    typeof draft.summary === 'string' &&
    typeof draft.image === 'string' &&
    Array.isArray(draft.tags) &&
    typeof draft.content === 'string' &&
    typeof draft.createdAt === 'number' &&
    typeof draft.updatedAt === 'number'
  )
}
