import { useSearchProfiles } from '@/hooks'
import { getFollowPackInfoFromEvent } from '@/lib/event-metadata'
import {
  getFeedFilter,
  getFeedInfoFromFilter,
  getFollowListAddress,
  isEmptyFilter,
  normalizeFeedFilter,
  parseFeedSource,
  parseListAddress
} from '@/lib/feed-source'
import { formatPubkey } from '@/lib/pubkey'
import { simplifyUrl } from '@/lib/url'
import { useFeed } from '@/providers/FeedProvider'
import client from '@/services/client.service'
import { TFeedFilter } from '@/types'
import { Event, kinds } from 'nostr-tools'
import { Hash, List, X } from 'lucide-react'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RelayIcon from '../RelayIcon'
import SearchInput from '../SearchInput'
import { Button } from '../ui/button'
import { SimpleUserAvatar } from '../UserAvatar'
import UserItem, { UserItemSkeleton } from '../UserItem'
import { SimpleUsername } from '../Username'

const SEARCH_DELAY_MS = 400
const MAX_PROFILES = 5

/** Puts together a feed from hashtags, people, lists of people and relays. */
export default function FeedSourcePicker({ close }: { close?: () => void }) {
  const { t } = useTranslation()
  const { feedInfo, switchToFeed } = useFeed()
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  // Starts from the open feed, so it can be extended.
  const [filter, setFilter] = useState(() => getFeedFilter(feedInfo))
  const { hashtags, pubkeys: people, lists, relays } = filter
  const [listTitles, setListTitles] = useState<Partial<Record<string, string>>>({})
  const source = useMemo(() => parseFeedSource(input), [input])
  const { profiles, isFetching } = useSearchProfiles(query, MAX_PROFILES)
  const isSearching = source.query !== query || (!!query && isFetching)

  useEffect(() => {
    const timer = setTimeout(() => setQuery(source.query), source.query ? SEARCH_DELAY_MS : 0)
    return () => clearTimeout(timer)
  }, [source.query])

  const foundPubkeys = source.query
    ? source.query === query
      ? profiles.map((profile) => profile.pubkey)
      : []
    : source.pubkeys
  // A word can be a name or a hashtag.
  const suggestedHashtags = source.hashtags.length
    ? source.hashtags
    : /^[\p{L}\p{N}\p{M}_]+$/u.test(source.query)
      ? [source.query.toLowerCase()]
      : []

  const add = (added: Partial<TFeedFilter>) => {
    setFilter(
      (prev) =>
        normalizeFeedFilter({
          hashtags: [...prev.hashtags, ...(added.hashtags ?? [])],
          pubkeys: [...prev.pubkeys, ...(added.pubkeys ?? [])],
          lists: [...prev.lists, ...(added.lists ?? [])],
          relays: [...prev.relays, ...(added.relays ?? [])]
        }) ?? prev
    )
    setInput('')
  }

  const open = (opened: TFeedFilter) => {
    const newFeedInfo = getFeedInfoFromFilter(opened)
    if (!newFeedInfo) return
    switchToFeed(newFeedInfo)
    close?.()
  }

  const followingInstead = () => {
    const next = {
      ...filter,
      pubkeys: [],
      lists: [...lists, { id: getFollowListAddress(people[0]) }]
    }
    // With other filters around, let the user look at the combination first.
    if (hashtags.length || lists.length || relays.length) setFilter(next)
    else open(next)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && input) {
      event.stopPropagation()
      setInput('')
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      if (!input.trim()) {
        open(filter)
      } else if (!source.query) {
        // A pasted text can hold several things; take all of them.
        add({
          hashtags: source.hashtags,
          pubkeys: source.pubkeys,
          lists: source.listId ? [{ id: source.listId, name: listTitles[source.listId] }] : [],
          relays: source.relayUrl ? [source.relayUrl] : []
        })
      } else if (foundPubkeys.length) {
        // A search only means its first match.
        add({ pubkeys: foundPubkeys.slice(0, 1) })
      } else if (!isSearching && suggestedHashtags.length) {
        add({ hashtags: suggestedHashtags })
      }
    }
  }

  const hasResults = !!(
    foundPubkeys.length ||
    suggestedHashtags.length ||
    source.listId ||
    source.relayUrl
  )
  const groupCount = [hashtags, [...people, ...lists], relays].filter(({ length }) => length).length

  return (
    <div className="space-y-2">
      <SearchInput
        value={input}
        placeholder={t('Name, npub, #hashtag, list address, or relay URL')}
        aria-label={t('Name, npub, #hashtag, list address, or relay URL')}
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      {!!input.trim() && (
        <div className="rounded-lg border p-1">
          {source.relayUrl && (
            <ResultItem onSelect={() => add({ relays: [source.relayUrl!] })}>
              <RelayIcon url={source.relayUrl} className="shrink-0" />
              <div className="w-0 flex-1 truncate">{simplifyUrl(source.relayUrl)}</div>
            </ResultItem>
          )}
          {source.listId && (
            <ListResult
              key={source.listId}
              id={source.listId}
              onTitle={(id, title) => setListTitles((prev) => ({ ...prev, [id]: title }))}
              onSelect={() =>
                add({ lists: [{ id: source.listId!, name: listTitles[source.listId!] }] })
              }
            />
          )}
          {foundPubkeys.map((pubkey) => (
            <ResultItem key={pubkey} onSelect={() => add({ pubkeys: [pubkey] })}>
              <UserItem
                userId={pubkey}
                className="pointer-events-none w-full"
                hideFollowButton
                showFollowingBadge
              />
            </ResultItem>
          ))}
          {!!source.query && isSearching && !foundPubkeys.length && (
            <div className="px-2">
              <UserItemSkeleton hideFollowButton />
            </div>
          )}
          {suggestedHashtags.length > 0 && (
            <ResultItem onSelect={() => add({ hashtags: suggestedHashtags })}>
              <Hash className="size-5 shrink-0" />
              <div className="w-0 flex-1 truncate" dir="auto">
                {suggestedHashtags.map((hashtag) => `#${hashtag}`).join(' ')}
              </div>
            </ResultItem>
          )}
          {!hasResults && !isSearching && (
            <div className="text-muted-foreground px-2 py-1.5 text-sm">{t('Nothing found')}</div>
          )}
        </div>
      )}

      {!isEmptyFilter(filter) && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {hashtags.map((hashtag) => (
              <Chip
                key={hashtag}
                onRemove={() =>
                  setFilter({ ...filter, hashtags: hashtags.filter((other) => other !== hashtag) })
                }
              >
                <span className="truncate ps-1" dir="auto">
                  #{hashtag}
                </span>
              </Chip>
            ))}
            {people.map((pubkey) => (
              <Chip
                key={pubkey}
                onRemove={() =>
                  setFilter({ ...filter, pubkeys: people.filter((other) => other !== pubkey) })
                }
              >
                <SimpleUserAvatar userId={pubkey} size="xSmall" />
                <SimpleUsername userId={pubkey} className="truncate" skeletonClassName="h-3" />
              </Chip>
            ))}
            {lists.map(({ id, name }) => (
              <Chip
                key={id}
                onRemove={() =>
                  setFilter({ ...filter, lists: lists.filter((other) => other.id !== id) })
                }
              >
                <List className="size-4 shrink-0" />
                <ListName id={id} name={name} />
              </Chip>
            ))}
            {relays.map((relay) => (
              <Chip
                key={relay}
                onRemove={() =>
                  setFilter({ ...filter, relays: relays.filter((other) => other !== relay) })
                }
              >
                <RelayIcon url={relay} className="size-5 shrink-0" />
                <span className="truncate">{simplifyUrl(relay)}</span>
              </Chip>
            ))}
          </div>
          {groupCount > 1 && (
            <p className="text-muted-foreground text-xs">
              {t(
                'Shows posts with any of the hashtags, by any of the people, on any of the relays.'
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => open(filter)}>
              {t('Show posts')}
            </Button>
            {people.length === 1 && (
              <Button size="sm" variant="outline" onClick={followingInstead}>
                {t('See their Following feed')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Chip({ onRemove, children }: { onRemove: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="bg-muted flex max-w-full items-center gap-1.5 rounded-full py-1 ps-1.5 pe-1 text-sm">
      {children}
      <button
        type="button"
        aria-label={t('Remove')}
        className="hover:bg-foreground/10 shrink-0 rounded-full p-1"
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

function ListName({ id, name }: { id: string; name?: string }) {
  const { t } = useTranslation()
  const address = useMemo(() => parseListAddress(id), [id])

  if (address?.kind === kinds.Contacts) {
    return (
      <>
        <SimpleUsername userId={address.pubkey} className="truncate" skeletonClassName="h-3" />
        <span className="shrink-0">· {t('Following')}</span>
      </>
    )
  }
  return (
    <span className="truncate" dir="auto">
      {name || address?.identifier}
    </span>
  )
}

function ListResult({
  id,
  onTitle,
  onSelect
}: {
  id: string
  onTitle: (id: string, title: string) => void
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const [list, setList] = useState<Event>()
  const [isFetching, setIsFetching] = useState(true)

  useEffect(() => {
    let cancelled = false
    const address = parseListAddress(id)
    if (!address) return
    client
      .fetchPeopleList(address, (event) => {
        if (cancelled) return
        setList(event)
        // A follow list goes by its owner's name instead.
        if (event.kind !== kinds.Contacts) onTitle(id, getFollowPackInfoFromEvent(event).title)
      })
      .catch((error) => console.error('Failed to fetch list:', error))
      .finally(() => {
        if (!cancelled) setIsFetching(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (!list) {
    return (
      <div className="text-muted-foreground px-2 py-1.5 text-sm">
        {t(isFetching ? 'loading...' : 'List not found')}
      </div>
    )
  }

  const { title, pubkeys } = getFollowPackInfoFromEvent(list)
  const isFollowList = list.kind === kinds.Contacts
  return (
    <ResultItem onSelect={onSelect}>
      <List className="size-5 shrink-0" />
      <div className="flex w-0 flex-1 items-center gap-1" dir="auto">
        {isFollowList ? (
          // Not their name: looking it up could sign the user in to this person's relays
          // before the user has chosen anything.
          <span className="truncate">
            {formatPubkey(list.pubkey)} · {t('Following')}
          </span>
        ) : (
          <span className="truncate">{title}</span>
        )}
      </div>
      <div className="text-muted-foreground shrink-0 text-xs">
        {t('n users', { count: pubkeys.length })}
      </div>
    </ResultItem>
  )
}

function ResultItem({ onSelect, children }: { onSelect: () => void; children: React.ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      className="hover:bg-accent focus-visible:bg-accent flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 outline-hidden"
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
    >
      {children}
    </div>
  )
}
