import NewNotesButton from '@/components/NewNotesButton'
import FeedSummary from '@/components/FeedSummary'
import { Button } from '@/components/ui/button'
import { NSFW_DISPLAY_POLICY, SPAMMER_PERCENTILE_THRESHOLD } from '@/constants'
import {
  compareEvents,
  getEventAuthorPubkey,
  getEventFeedTimestamp,
  getEventKey,
  getSafeFeedItemCount,
  getKeyFromTag,
  isMentioningMutedUsers,
  isNsfwEvent,
  isReplyNoteEvent,
  partitionIncomingFeedEvents,
  sortEventsDesc,
  sortRevisionOrderedFeedEventsDesc,
  sortRevisionOrderedFeedItemsDesc
} from '@/lib/event'
import { isRelayDisconnectReason } from '@/lib/relay'
import { tagNameEquals } from '@/lib/tag'
import { mergeTimelines } from '@/lib/timeline'
import { useContentPolicy } from '@/providers/ContentPolicyProvider'
import { useDeletedEvent } from '@/providers/DeletedEventProvider'
import { useMuteList } from '@/providers/MuteListProvider'
import { useNostr } from '@/providers/NostrProvider'
import { getScrollBehavior } from '@/lib/motion'
import { usePageActive } from '@/providers/PageActiveProvider'
import { useScrollArea } from '@/providers/ScrollAreaProvider'
import { useUserTrust } from '@/providers/UserTrustProvider'
import client from '@/services/client.service'
import threadService from '@/services/thread.service'
import { TFeedSubRequest } from '@/types'
import dayjs from 'dayjs'
import { Event, kinds, type Filter } from 'nostr-tools'
import { decode } from 'nostr-tools/nip19'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'
import { Virtuoso } from 'react-virtuoso'
import PullToRefresh from '../PullToRefresh'
import { toast } from 'sonner'
import { LoadingBar } from '../LoadingBar'
import NoteCard, { NoteCardLoadingSkeleton } from '../NoteCard'
import PinnedNoteCard from '../PinnedNoteCard'

const LIMIT = 200
const ALGO_LIMIT = 500
// Lets Virtuoso skip probing the first row, which may be a card that hides itself.
const DEFAULT_ROW_HEIGHT = 200
// rAF never fires in background tabs, so a timer bounds how long live events wait.
const LIVE_FLUSH_FALLBACK_MS = 200

const EMPTY_REPOSTERS = Object.freeze([] as string[]) as string[]

/** A filter is selective when the indexed event store can answer it: specific authors,
 * ids, or at least one single-letter tag selector (#t, #e, #p, ...). */
function isSelectiveFeedFilter(filter: Filter) {
  if (filter.authors?.length) return true
  if (filter.ids?.length) return true
  return Object.keys(filter).some(
    (key) => /^#[a-zA-Z]$/.test(key) && (filter[key as `#${string}`]?.length ?? 0) > 0
  )
}

/** Reuse the previous array instance when a row's reposters are unchanged, so memoized rows don't re-render. */
function stableReposters(
  key: string,
  repostersMap: Map<string, Set<string>>,
  previousByKey: Map<string, string[]>
): string[] {
  const set = repostersMap.get(key)
  if (!set || set.size === 0) return EMPTY_REPOSTERS
  const next = Array.from(set)
  const previous = previousByKey.get(key)
  if (
    previous &&
    previous.length === next.length &&
    next.every((pubkey, index) => pubkey === previous[index])
  ) {
    return previous
  }
  return next
}

type TListItem =
  | { kind: 'pinned'; key: string; eventId: string }
  | { kind: 'note'; key: string; event: Event; reposters: string[] }

type TVirtuosoFooterContext = {
  state: 'skeleton' | 'end' | 'empty'
  showRetry: boolean
  onRetry: () => void
  onReload: () => void
}

function VirtuosoFooter({ context }: { context?: TVirtuosoFooterContext }) {
  const { t } = useTranslation()
  if (!context) return null

  if (context.state === 'skeleton') {
    return <NoteCardLoadingSkeleton />
  }

  if (context.state === 'end') {
    return (
      <div className="mt-2 flex flex-col items-center gap-3">
        <div className="text-muted-foreground text-center text-sm">{t('no more notes')}</div>
        {context.showRetry && (
          <Button variant="outline" size="sm" onClick={context.onRetry}>
            {t('Try loading more')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="mt-8 flex w-full flex-col items-center justify-center gap-4">
      <div className="text-muted-foreground text-center">
        <div className="text-lg font-medium">{t('No notes found')}</div>
        <div className="mt-1 text-sm">{t('Try again later or check your connection')}</div>
      </div>
      <Button size="lg" onClick={context.onReload}>
        {t('Reload')}
      </Button>
    </div>
  )
}

const VIRTUOSO_COMPONENTS = {
  Footer: VirtuosoFooter
}

export type TNoteListRef = {
  scrollToTop: (behavior?: ScrollBehavior) => void
  refresh: () => void
}

const NoteList = forwardRef<
  TNoteListRef,
  {
    subRequests: TFeedSubRequest[]
    showKinds?: number[]
    filterMutedNotes?: boolean
    hideReplies?: boolean
    hideSpam?: boolean
    trustScoreThreshold?: number
    onlyFromRelays?: boolean
    /** Called when the user refreshes, by button or by pulling. */
    onRefresh?: () => void
    areAlgoRelays?: boolean
    showRelayCloseReason?: boolean
    pinnedEventIds?: string[]
    filterFn?: (event: Event) => boolean
    showNewNotesDirectly?: boolean
    /** Kept for consumers; local-first reads are driven by filter selectivity, not this flag. */
    isPubkeyFeed?: boolean
    onFilteredCountChange?: (count: number) => void
  }
>(
  (
    {
      subRequests,
      showKinds,
      filterMutedNotes = true,
      hideReplies = false,
      hideSpam = false,
      trustScoreThreshold,
      areAlgoRelays = false,
      showRelayCloseReason = false,
      pinnedEventIds,
      filterFn,
      showNewNotesDirectly = false,
      onlyFromRelays = false,
      onRefresh,
      onFilteredCountChange
    },
    ref
  ) => {
    const active = usePageActive()
    const { pubkey, startLogin } = useNostr()
    const { isSpammer, meetsMinTrustScore } = useUserTrust()
    const { mutePubkeySet, mutedWords } = useMuteList()
    const { hideContentMentioningMutedUsers, nsfwDisplayPolicy } = useContentPolicy()
    const { isEventDeleted } = useDeletedEvent()
    const [storedEvents, setStoredEvents] = useState<Event[]>([])
    const [events, setEvents] = useState<Event[]>([])
    const [newEvents, setNewEvents] = useState<Event[]>([])
    const [initialLoading, setInitialLoading] = useState(true)
    const [filtering, setFiltering] = useState(false)
    const [timelineKey, setTimelineKey] = useState<string | undefined>(undefined)
    const [filteredNotes, setFilteredNotes] = useState<
      { key: string; event: Event; reposters: string[] }[]
    >([])
    const [filteredNewEvents, setFilteredNewEvents] = useState<Event[]>([])
    const [refreshCount, setRefreshCount] = useState(0)
    const [reachedTimelineEnd, setReachedTimelineEnd] = useState(false)
    const [hasMore, setHasMore] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const loadingMoreRef = useRef(false)
    const pendingEndReachedRef = useRef(false)
    // Bumped whenever the feed's contents are reset; asynchronous work started for
    // an earlier generation must not write into the current one.
    const feedGenerationRef = useRef(0)
    const handledRefreshCountRef = useRef(0)
    const topRef = useRef<HTMLDivElement | null>(null)
    const eventsRef = useRef(events)
    eventsRef.current = events
    const filteredNotesRef = useRef(filteredNotes)
    filteredNotesRef.current = filteredNotes
    const sinceRef = useRef<number | undefined>(undefined)
    sinceRef.current = newEvents.length
      ? newEvents[0].created_at + 1
      : events.length
        ? events[0].created_at + 1
        : undefined
    const showNewNotesDirectlyRef = useRef(showNewNotesDirectly)
    showNewNotesDirectlyRef.current = showNewNotesDirectly

    const subRequestsKey = useMemo(() => JSON.stringify(subRequests), [subRequests])
    const showKindsKey = useMemo(() => JSON.stringify(showKinds), [showKinds])
    const feedSummaryScopeKey = useMemo(
      () =>
        JSON.stringify([
          subRequests,
          showKinds,
          hideReplies,
          hideSpam,
          trustScoreThreshold,
          refreshCount
        ]),
      [subRequestsKey, showKindsKey, hideReplies, hideSpam, trustScoreThreshold, refreshCount]
    )

    const pinnedEventHexIdSet = useMemo(() => {
      const set = new Set<string>()
      pinnedEventIds?.forEach((id) => {
        try {
          const { type, data } = decode(id)
          if (type === 'nevent') {
            set.add(data.id)
          }
        } catch {
          // ignore
        }
      })
      return set
    }, [pinnedEventIds?.join(',')])

    const shouldHideEvent = useCallback(
      (evt: Event) => {
        if (pinnedEventHexIdSet.has(evt.id)) return true
        if (isEventDeleted(evt)) return true
        if (
          nsfwDisplayPolicy === NSFW_DISPLAY_POLICY.HIDE &&
          evt.pubkey !== pubkey &&
          isNsfwEvent(evt)
        ) {
          return true
        }
        const authorPubkey = getEventAuthorPubkey(evt)
        if (filterMutedNotes && mutePubkeySet.has(authorPubkey)) return true
        if (
          filterMutedNotes &&
          hideContentMentioningMutedUsers &&
          isMentioningMutedUsers(evt, mutePubkeySet)
        ) {
          return true
        }
        if (filterFn && !filterFn(evt)) {
          return true
        }
        if (mutedWords.length > 0) {
          const contentLower = evt.content.toLowerCase()
          for (const word of mutedWords) {
            if (contentLower.includes(word)) {
              return true
            }
          }
        }

        return false
      },
      [
        mutePubkeySet,
        isEventDeleted,
        filterFn,
        mutedWords,
        pinnedEventHexIdSet,
        nsfwDisplayPolicy,
        pubkey
      ]
    )

    useEffect(() => {
      const generation = feedGenerationRef.current
      const processEvents = async () => {
        // Store processed event keys to avoid duplicates
        const keySet = new Set<string>()
        // Map to track reposters for each event key
        const repostersMap = new Map<string, Set<string>>()
        // Reposters arrays of the previous pass, to keep unchanged rows referentially stable
        const previousRepostersByKey = new Map<string, string[]>()
        filteredNotesRef.current.forEach(({ key, reposters }) => {
          previousRepostersByKey.set(key, reposters)
        })
        // Final list of filtered events
        const filteredEvents: Event[] = []
        const keys: string[] = []

        let mergedEvents: Event[] = events
        if (
          storedEvents.length &&
          (!events.length || storedEvents[0].created_at >= events[events.length - 1].created_at)
        ) {
          mergedEvents = mergeTimelines([storedEvents, events])
        }
        mergedEvents.forEach((evt) => {
          const key = getEventKey(evt)
          if (keySet.has(key)) return
          keySet.add(key)

          if (shouldHideEvent(evt)) return
          if (hideReplies && isReplyNoteEvent(evt)) return
          if (evt.kind !== kinds.Repost && evt.kind !== kinds.GenericRepost) {
            filteredEvents.push(evt)
            keys.push(key)
            return
          }

          let targetEventKey: string | undefined
          let eventFromContent: Event | null = null
          const targetTag = evt.tags.find(tagNameEquals('a')) ?? evt.tags.find(tagNameEquals('e'))
          if (targetTag) {
            targetEventKey = getKeyFromTag(targetTag)
          } else {
            // Attempt to extract the target event from the repost content
            if (evt.content) {
              try {
                eventFromContent = JSON.parse(evt.content) as Event
              } catch {
                eventFromContent = null
              }
            }
            if (eventFromContent) {
              if (
                eventFromContent.kind === kinds.Repost ||
                eventFromContent.kind === kinds.GenericRepost
              ) {
                return
              }
              if (shouldHideEvent(evt)) return

              targetEventKey = getEventKey(eventFromContent)
            }
          }

          if (targetEventKey) {
            // Add to reposters map
            const reposters = repostersMap.get(targetEventKey)
            if (reposters) {
              reposters.add(evt.pubkey)
            } else {
              repostersMap.set(targetEventKey, new Set([evt.pubkey]))
            }

            // If the target event is not already included, add it now
            if (!keySet.has(targetEventKey)) {
              filteredEvents.push(evt)
              keys.push(targetEventKey)
              keySet.add(targetEventKey)
            }
          }
        })

        const _trustScoreThreshold = hideSpam
          ? SPAMMER_PERCENTILE_THRESHOLD
          : (trustScoreThreshold ?? 0)
        if (!_trustScoreThreshold || _trustScoreThreshold <= 0) {
          const notes = filteredEvents.map((evt, i) => {
            const key = keys[i]
            return {
              key,
              event: evt,
              reposters: stableReposters(key, repostersMap, previousRepostersByKey)
            }
          })
          setFilteredNotes(
            areAlgoRelays ? notes : sortRevisionOrderedFeedItemsDesc(notes, ({ event }) => event)
          )
          return
        }

        const _filteredNotes = (
          await Promise.all(
            filteredEvents.map(async (evt, i) => {
              // Check trust score filter
              if (!(await meetsMinTrustScore(getEventAuthorPubkey(evt), _trustScoreThreshold))) {
                return null
              }
              const key = keys[i]
              return {
                key,
                event: evt,
                reposters: stableReposters(key, repostersMap, previousRepostersByKey)
              }
            })
          )
        ).filter(Boolean) as {
          key: string
          event: Event
          reposters: string[]
        }[]

        if (generation !== feedGenerationRef.current) return
        setFilteredNotes(
          areAlgoRelays
            ? _filteredNotes
            : sortRevisionOrderedFeedItemsDesc(_filteredNotes, ({ event }) => event)
        )
      }

      setFiltering(true)
      processEvents().finally(() => setFiltering(false))
    }, [
      events,
      storedEvents,
      shouldHideEvent,
      hideReplies,
      hideSpam,
      meetsMinTrustScore,
      trustScoreThreshold,
      areAlgoRelays
    ])

    useEffect(() => {
      onFilteredCountChange?.(filteredNotes.length)
    }, [filteredNotes.length, onFilteredCountChange])

    useEffect(() => {
      const generation = feedGenerationRef.current
      const processNewEvents = async () => {
        const keySet = new Set<string>()
        const filteredEvents: Event[] = []

        newEvents.forEach((event) => {
          if (shouldHideEvent(event)) return
          if (hideReplies && isReplyNoteEvent(event)) return

          const key = getEventKey(event)
          if (keySet.has(key)) {
            return
          }
          keySet.add(key)
          filteredEvents.push(event)
        })

        const _trustScoreThreshold = hideSpam
          ? SPAMMER_PERCENTILE_THRESHOLD
          : (trustScoreThreshold ?? 0)
        if (!_trustScoreThreshold || _trustScoreThreshold <= 0) {
          setFilteredNewEvents(
            areAlgoRelays ? filteredEvents : sortRevisionOrderedFeedEventsDesc(filteredEvents)
          )
          return
        }

        const _filteredNotes = (
          await Promise.all(
            filteredEvents.map(async (evt) => {
              const authorPubkey = getEventAuthorPubkey(evt)
              if (hideSpam && (await isSpammer(authorPubkey))) {
                return null
              }
              // Check trust score filter
              if (!(await meetsMinTrustScore(authorPubkey, _trustScoreThreshold))) {
                return null
              }
              return evt
            })
          )
        ).filter(Boolean) as Event[]
        if (generation !== feedGenerationRef.current) return
        setFilteredNewEvents(
          areAlgoRelays ? _filteredNotes : sortRevisionOrderedFeedEventsDesc(_filteredNotes)
        )
      }
      processNewEvents()
    }, [
      newEvents,
      shouldHideEvent,
      isSpammer,
      hideSpam,
      meetsMinTrustScore,
      trustScoreThreshold,
      areAlgoRelays
    ])

    const scrollToTop = (behavior: ScrollBehavior = 'instant') => {
      setTimeout(() => {
        topRef.current?.scrollIntoView({ behavior: getScrollBehavior(behavior), block: 'start' })
      }, 20)
    }

    const refresh = () => {
      onRefresh?.()
      scrollToTop()
      setTimeout(() => {
        setRefreshCount((count) => count + 1)
      }, 500)
    }

    useImperativeHandle(ref, () => ({ scrollToTop, refresh }), [onRefresh])

    useEffect(() => {
      feedGenerationRef.current++
      sinceRef.current = undefined
      setTimelineKey(undefined)
      setEvents([])
      setStoredEvents([])
      setNewEvents([])
      setReachedTimelineEnd(false)
      setHasMore(true)
      pendingEndReachedRef.current = false
    }, [subRequestsKey, refreshCount, showKindsKey])

    useEffect(() => {
      if (!subRequests.length || !active) return

      let cancelled = false

      const handleNewEvents = (incomingEvents: Event[]) => {
        let recentEvents = incomingEvents
        if (!areAlgoRelays) {
          const visibleHeadEvent = filteredNotesRef.current[0]?.event
          let feedHeadTimestamp = visibleHeadEvent
            ? getEventFeedTimestamp(visibleHeadEvent)
            : undefined
          if (feedHeadTimestamp === undefined) {
            const fallbackHeadEvent = sortRevisionOrderedFeedEventsDesc(eventsRef.current)[0]
            feedHeadTimestamp = fallbackHeadEvent
              ? getEventFeedTimestamp(fallbackHeadEvent)
              : undefined
          }
          const partitioned = partitionIncomingFeedEvents(incomingEvents, feedHeadTimestamp)
          recentEvents = partitioned.recentEvents

          if (partitioned.historicalEvents.length) {
            const historicalEventsByKey = new Map<string, Event>()
            partitioned.historicalEvents.forEach((event) => {
              const key = getEventKey(event)
              const current = historicalEventsByKey.get(key)
              if (!current || compareEvents(event, current) > 0) {
                historicalEventsByKey.set(key, event)
              }
            })
            setEvents((oldEvents) => mergeTimelines([partitioned.historicalEvents, oldEvents]))
            setNewEvents((oldEvents) =>
              oldEvents.filter((event) => {
                const historicalEvent = historicalEventsByKey.get(getEventKey(event))
                return !historicalEvent || compareEvents(event, historicalEvent) > 0
              })
            )
          }
        }

        if (!recentEvents.length) return

        if (showNewNotesDirectlyRef.current) {
          setEvents((oldEvents) => mergeTimelines([recentEvents, oldEvents]))
        } else {
          const isAtTop = (() => {
            if (!topRef.current) return true
            const rect = topRef.current.getBoundingClientRect()
            return rect.top >= 50
          })()

          if (isAtTop) {
            setEvents((oldEvents) => mergeTimelines([recentEvents, oldEvents]))
          } else {
            setNewEvents((oldEvents) => mergeTimelines([recentEvents, oldEvents]))
          }
        }
      }

      // Live events are merged once per frame instead of running a full
      // merge/filter/sort pass for every single event.
      let pendingLiveEvents: Event[] = []
      let flushRafId: number | undefined
      let flushTimeoutId: ReturnType<typeof setTimeout> | undefined

      const cancelLiveEventFlush = () => {
        if (flushRafId !== undefined) cancelAnimationFrame(flushRafId)
        clearTimeout(flushTimeoutId)
        flushRafId = undefined
        flushTimeoutId = undefined
      }

      const flushLiveEvents = () => {
        cancelLiveEventFlush()
        if (!pendingLiveEvents.length) return
        const batch = pendingLiveEvents
        pendingLiveEvents = []
        // mergeTimelines expects descending inputs; live events arrive unordered.
        handleNewEvents(sortEventsDesc(batch))
        threadService.addRepliesToThread(batch)
      }

      const scheduleLiveEventFlush = () => {
        if (flushTimeoutId !== undefined) return
        // Whichever fires first cancels the other, so a tab hidden after the frame
        // was requested still flushes.
        flushRafId = requestAnimationFrame(flushLiveEvents)
        flushTimeoutId = setTimeout(flushLiveEvents, LIVE_FLUSH_FALLBACK_MS)
      }

      async function init() {
        setInitialLoading(true)

        if (showKinds?.length === 0 && subRequests.every(({ filter }) => !filter.kinds)) {
          return () => {}
        }

        const since = sinceRef.current

        // Search results are relay-ranked, not feed events: never persist or prefill them.
        const hasSearchFilter = subRequests.some(({ filter }) => !!filter.search)
        // Local-first open: selective filters can be answered from the indexed event
        // store. Plain relay feeds are defined by what the relay holds, and algo feeds
        // by the algorithm, so neither reads the local store.
        const canReadLocalStore =
          !areAlgoRelays &&
          !onlyFromRelays &&
          !hasSearchFilter &&
          subRequests.every(({ filter }) => isSelectiveFeedFilter(filter))

        if (canReadLocalStore) {
          const localFilters = subRequests.map(({ filter }) => {
            const localFilter: Filter = {
              kinds: showKinds ?? [],
              ...filter
            }
            delete localFilter.limit
            delete localFilter.since
            delete localFilter.until
            delete localFilter.search
            return localFilter
          })
          try {
            const storedEvents = await client.getEventsFromIndexed(localFilters, LIMIT)
            if (cancelled) return () => {}
            threadService.addRepliesToThread(storedEvents, false)
            setStoredEvents(storedEvents)
          } catch (error) {
            // Prefill is optional; the relays can still answer.
            console.error('Failed to read stored notes:', error)
          }
        }

        const preprocessedSubRequests = await Promise.all(
          subRequests.map(async ({ urls, filter }) => {
            const relays = urls.length ? urls : await client.determineRelaysByFilter(filter)
            return {
              urls: relays,
              filter: {
                kinds: showKinds ?? [],
                ...filter,
                limit: areAlgoRelays ? ALGO_LIMIT : LIMIT
              }
            }
          })
        )

        if (cancelled) return () => {}

        const forceRefresh = handledRefreshCountRef.current !== refreshCount
        handledRefreshCountRef.current = refreshCount
        const { closer, timelineKey } = await client.subscribeTimeline(
          preprocessedSubRequests,
          {
            onEvents: (events, eosed) => {
              if (cancelled) return
              if (events.length > 0) {
                if (!since) {
                  setEvents(events)
                } else {
                  const newEvents = events.filter((evt) => evt.created_at >= since)
                  handleNewEvents(newEvents)
                }
              }
              if (eosed) {
                threadService.addRepliesToThread(events)
                setInitialLoading(false)
              }
            },
            onNew: (event) => {
              if (cancelled) return
              pendingLiveEvents.push(event)
              scheduleLiveEventFlush()
            },
            onClose: (url, reason) => {
              if (!showRelayCloseReason) return
              if (isRelayDisconnectReason(reason)) return

              toast.error(`${url}: ${reason}`)
            }
          },
          {
            startLogin,
            needSort: !areAlgoRelays,
            needSaveToDb: !hasSearchFilter,
            forceRefresh
          }
        )
        if (!cancelled) setTimelineKey(timelineKey)
        return closer
      }

      const promise = init().catch((error) => {
        console.error('Failed to load notes:', error)
        if (!cancelled) setInitialLoading(false)
        return () => {}
      })
      return () => {
        cancelled = true
        cancelLiveEventFlush()
        pendingLiveEvents = []
        promise.then((closer) => closer())
      }
    }, [subRequestsKey, refreshCount, showKindsKey, active])

    const handleLoadMore = useCallback(async () => {
      if (!timelineKey || areAlgoRelays) return false
      const generation = feedGenerationRef.current
      const newEvents = await client.loadMoreTimeline(
        timelineKey,
        events.length ? events[events.length - 1].created_at - 1 : dayjs().unix(),
        LIMIT
      )
      // The feed was reset meanwhile; this page belongs to the previous one.
      if (generation !== feedGenerationRef.current) return true
      if (newEvents.length === 0) {
        setReachedTimelineEnd(true)
        return false
      }
      setReachedTimelineEnd(false)
      threadService.addRepliesToThread(newEvents)
      setEvents((oldEvents) => [...oldEvents, ...newEvents])
      return true
    }, [timelineKey, events, areAlgoRelays])

    const fetchOlder = useCallback(() => {
      if (loadingMoreRef.current || !timelineKey) return
      loadingMoreRef.current = true
      setLoadingMore(true)
      handleLoadMore()
        .then((more) => {
          setHasMore(more)
        })
        .catch((error) => {
          console.error('Failed to load more notes:', error)
          setHasMore(false)
        })
        .finally(() => {
          loadingMoreRef.current = false
          setLoadingMore(false)
        })
    }, [timelineKey, handleLoadMore])

    // Virtuoso emits endReached only once per distinct [lastIndex, data reference],
    // so an emission dropped while the gates are closed must be replayed manually.
    const handleEndReached = useCallback(() => {
      if (!active || initialLoading) {
        pendingEndReachedRef.current = true
        return
      }
      if (areAlgoRelays || !hasMore) return
      fetchOlder()
    }, [active, initialLoading, areAlgoRelays, hasMore, fetchOlder])

    const relayCreatedAtCursor = events.length ? events[events.length - 1].created_at : undefined
    const displayableNoteCount = useMemo(
      () =>
        areAlgoRelays || reachedTimelineEnd
          ? filteredNotes.length
          : getSafeFeedItemCount(filteredNotes, relayCreatedAtCursor, ({ event }) => event),
      [filteredNotes, relayCreatedAtCursor, areAlgoRelays, reachedTimelineEnd]
    )

    const listItems = useMemo<TListItem[]>(() => {
      const pinned: TListItem[] = (pinnedEventIds ?? []).map((id): TListItem => ({
        kind: 'pinned',
        key: id,
        eventId: id
      }))
      const notes: TListItem[] = filteredNotes
        .slice(0, displayableNoteCount)
        .map(({ key, event, reposters }): TListItem => ({ kind: 'note', key, event, reposters }))
      return [...pinned, ...notes]
    }, [pinnedEventIds, filteredNotes, displayableNoteCount])

    const computeItemKey = useCallback((_index: number, item: TListItem) => item.key, [])

    // endReached never fires for an empty list, so idle empty lists page backwards on
    // their own until events show up or the relay is exhausted; also replays an
    // endReached that was dropped while the gates were closed.
    useEffect(() => {
      if (
        !active ||
        initialLoading ||
        filtering ||
        loadingMore ||
        !hasMore ||
        areAlgoRelays ||
        !timelineKey
      ) {
        return
      }
      if (pendingEndReachedRef.current) {
        pendingEndReachedRef.current = false
        fetchOlder()
        return
      }
      if (listItems.length === 0) {
        fetchOlder()
      }
    }, [
      active,
      initialLoading,
      filtering,
      loadingMore,
      hasMore,
      areAlgoRelays,
      timelineKey,
      listItems.length,
      fetchOlder
    ])

    const itemContent = useCallback(
      (_index: number, item: TListItem) => {
        // Cards can render nothing: unresolved or muted repost targets, invalid zap
        // receipts, missing pinned notes. Virtuoso stalls on rows without a height.
        return (
          <div className="min-h-px" data-virtualized-row>
            {item.kind === 'pinned' ? (
              <PinnedNoteCard eventId={item.eventId} className="w-full" />
            ) : (
              <NoteCard
                className="w-full"
                event={item.event}
                filterMutedNotes={filterMutedNotes}
                reposters={item.reposters}
              />
            )}
          </div>
        )
      },
      [filterMutedNotes]
    )

    const footerState = useMemo<'skeleton' | 'end' | 'empty'>(() => {
      if (initialLoading || filtering || loadingMore || (hasMore && !areAlgoRelays)) {
        return 'skeleton'
      }
      return events.length ? 'end' : 'empty'
    }, [initialLoading, filtering, loadingMore, hasMore, areAlgoRelays, events.length])

    const onReload = useCallback(() => setRefreshCount((count) => count + 1), [])

    const virtuosoContext = useMemo<TVirtuosoFooterContext>(
      () => ({
        state: footerState,
        showRetry: !areAlgoRelays,
        onRetry: fetchOlder,
        onReload
      }),
      [footerState, areAlgoRelays, fetchOlder, onReload]
    )

    const { scrollAreaRef } = useScrollArea()
    const useWindowScrollMode = !scrollAreaRef
    const [customScrollParent, setCustomScrollParent] = useState<HTMLDivElement | null>(null)
    useLayoutEffect(() => {
      // The ref is null during the first render; pick it up reactively once attached.
      setCustomScrollParent(scrollAreaRef?.current ?? null)
    })

    const showNewEvents = () => {
      setEvents((oldEvents) => mergeTimelines([newEvents, oldEvents]))
      setNewEvents([])
      setTimeout(() => {
        scrollToTop('smooth')
      }, 0)
    }

    return (
      <div>
        <FeedSummary
          items={filteredNotes}
          scopeKey={feedSummaryScopeKey}
          isEventHidden={shouldHideEvent}
        />
        <div ref={topRef} className="scroll-mt-(--sticky-top)" />
        {initialLoading && <LoadingBar />}
        <PullToRefresh
          onRefresh={async () => {
            refresh()
            await new Promise((resolve) => setTimeout(resolve, 1000))
          }}
        >
          {(useWindowScrollMode || customScrollParent) && (
            <div className="min-h-screen">
              <Virtuoso
                key={useWindowScrollMode ? 'window' : 'panel'}
                data={listItems}
                defaultItemHeight={DEFAULT_ROW_HEIGHT}
                itemContent={itemContent}
                computeItemKey={computeItemKey}
                components={VIRTUOSO_COMPONENTS}
                context={virtuosoContext}
                endReached={handleEndReached}
                overscan={1000}
                increaseViewportBy={1000}
                skipAnimationFrameInResizeObserver
                useWindowScroll={useWindowScrollMode}
                customScrollParent={
                  useWindowScrollMode ? undefined : (customScrollParent ?? undefined)
                }
              />
            </div>
          )}
        </PullToRefresh>
        <div className="h-20" />
        {filteredNewEvents.length > 0 && (
          <NewNotesButton newEvents={filteredNewEvents} onClick={showNewEvents} />
        )}
      </div>
    )
  }
)
NoteList.displayName = 'NoteList'
export default NoteList
