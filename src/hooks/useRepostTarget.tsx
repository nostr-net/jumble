import { generateBech32IdFromATag, generateBech32IdFromETag, tagNameEquals } from '@/lib/tag'
import client from '@/services/client.service'
import lightning from '@/services/lightning.service'
import threadService from '@/services/thread.service'
import { Event, kinds, verifyEvent } from 'nostr-tools'
import { useEffect, useState } from 'react'

export function isRepostEvent(event?: Event | null): boolean {
  if (!event) return false
  return event.kind === kinds.Repost || event.kind === kinds.GenericRepost
}

async function resolveRepostTarget(event: Event): Promise<Event | null> {
  let eventFromContent: Event | null = null
  if (event.content) {
    try {
      eventFromContent = JSON.parse(event.content) as Event
    } catch {
      eventFromContent = null
    }
  }
  if (eventFromContent && verifyEvent(eventFromContent)) {
    if (isRepostEvent(eventFromContent)) return null
    if (
      eventFromContent.kind === kinds.Zap &&
      !(await lightning.validateZapReceipt(eventFromContent))
    ) {
      return null
    }
    client.addEventToCache(eventFromContent)
    const targetId = eventFromContent.id
    if (client.getSeenEventRelays(targetId).length === 0) {
      client.getSeenEventRelays(event.id).forEach((relay) => {
        client.trackEventSeenOn(targetId, relay)
      })
    }
    return eventFromContent
  }

  let targetEventId: string | undefined
  const aTag = event.tags.find(tagNameEquals('a'))
  if (aTag) {
    targetEventId = generateBech32IdFromATag(aTag)
  } else {
    const eTag = event.tags.find(tagNameEquals('e'))
    if (eTag) {
      targetEventId = generateBech32IdFromETag(eTag)
    }
  }
  if (!targetEventId) return null

  const fetched = await client.fetchEvent(targetEventId)
  if (!fetched || isRepostEvent(fetched)) return null
  if (fetched.kind === kinds.Zap && !(await lightning.validateZapReceipt(fetched))) return null
  return fetched
}

/**
 * Resolves the target event of a kind 6 / 16 (generic) repost.
 *
 * 1. Tries to parse and verify the inline event in `content` (NIP-18).
 * 2. Falls back to fetching via the first `e` or `a` tag.
 * 3. Refuses to recurse: if the target itself is a repost, returns no target.
 *
 * Callers should guard with `isRepostEvent` before consuming the result.
 */
export function useRepostTarget(event?: Event | null) {
  // Tied to the repost it belongs to, so a render before the effect below runs
  // reports "resolving" instead of an unresolved target.
  const [resolved, setResolved] = useState<{ repost: Event; target: Event | null } | null>(null)

  useEffect(() => {
    if (!event || !isRepostEvent(event)) {
      setResolved(null)
      return
    }

    let cancelled = false
    resolveRepostTarget(event)
      .catch((error) => {
        console.error('Failed to resolve repost target:', error)
        return null
      })
      .then((target) => {
        if (cancelled) return
        setResolved({ repost: event, target })
        if (target) threadService.addRepliesToThread([target])
      })

    return () => {
      cancelled = true
    }
  }, [event])

  const isResolved = !!event && resolved?.repost === event
  return {
    targetEvent: isResolved ? resolved.target : null,
    isResolving: isRepostEvent(event) && !isResolved
  }
}
