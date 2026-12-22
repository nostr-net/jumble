import { useSearchProfiles } from '@/hooks'
import { getFollowPackInfoFromEvent } from '@/lib/event-metadata'
import { getFollowListAddress, parseFeedSource, parseListAddress } from '@/lib/feed-source'
import { formatPubkey } from '@/lib/pubkey'
import { simplifyUrl } from '@/lib/url'
import { useFeed } from '@/providers/FeedProvider'
import client from '@/services/client.service'
import { Event, kinds } from 'nostr-tools'
import { List, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RelayIcon from '../RelayIcon'
import SearchInput from '../SearchInput'
import { Button } from '../ui/button'
import { SimpleUserAvatar } from '../UserAvatar'
import UserItem, { UserItemSkeleton } from '../UserItem'
import { SimpleUsername } from '../Username'

const SEARCH_DELAY_MS = 400
const MAX_PROFILES = 5

/** Opens a feed from a name, npub, list address or relay URL. */
export default function FeedSourcePicker({ close }: { close?: () => void }) {
  const { t } = useTranslation()
  const { feedInfo, switchFeed } = useFeed()
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<string[]>(
    () => (feedInfo?.feedType === 'people' && feedInfo.pubkeys) || []
  )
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

  const addPeople = (pubkeys: string[]) => {
    setPeople((prev) => Array.from(new Set([...prev, ...pubkeys])))
    setInput('')
  }

  const openRelay = (relay: string) => {
    switchFeed('relay', { relay })
    close?.()
  }

  const openList = (listId: string, name?: string) => {
    switchFeed('list', { listId, name })
    close?.()
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && input) {
      event.stopPropagation()
      setInput('')
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      // A pasted text can hold several people; a search only means its first match.
      if (source.pubkeys.length) addPeople(source.pubkeys)
      else if (source.listId) openList(source.listId)
      else if (source.relayUrl) openRelay(source.relayUrl)
      else if (foundPubkeys.length) addPeople(foundPubkeys.slice(0, 1))
    }
  }

  const hasResults = !!(foundPubkeys.length || source.listId || source.relayUrl)

  return (
    <div className="space-y-2">
      <SearchInput
        value={input}
        placeholder={t('Name, npub, list address, or relay URL')}
        aria-label={t('Name, npub, list address, or relay URL')}
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      {!!input.trim() && (
        <div className="rounded-lg border p-1">
          {source.relayUrl && (
            <ResultItem onSelect={() => openRelay(source.relayUrl!)}>
              <RelayIcon url={source.relayUrl} className="shrink-0" />
              <div className="w-0 flex-1 truncate">{simplifyUrl(source.relayUrl)}</div>
            </ResultItem>
          )}
          {source.listId && (
            <ListResult
              key={source.listId}
              id={source.listId}
              onSelect={(name) => openList(source.listId!, name)}
            />
          )}
          {foundPubkeys.map((pubkey) => (
            <ResultItem key={pubkey} onSelect={() => addPeople([pubkey])}>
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
          {!hasResults && !isSearching && (
            <div className="text-muted-foreground px-2 py-1.5 text-sm">{t('Nothing found')}</div>
          )}
        </div>
      )}

      {people.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {people.map((pubkey) => (
              <div
                key={pubkey}
                className="bg-muted flex max-w-full items-center gap-1.5 rounded-full py-1 ps-1.5 pe-1 text-sm"
              >
                <SimpleUserAvatar userId={pubkey} size="xSmall" />
                <SimpleUsername userId={pubkey} className="truncate" skeletonClassName="h-3" />
                <button
                  type="button"
                  aria-label={t('Remove')}
                  className="hover:bg-foreground/10 shrink-0 rounded-full p-1"
                  onClick={() => setPeople((prev) => prev.filter((other) => other !== pubkey))}
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                switchFeed('people', { pubkeys: people })
                close?.()
              }}
            >
              {t('Show posts')}
            </Button>
            {people.length === 1 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => openList(getFollowListAddress(people[0]))}
              >
                {t('See their Following feed')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function ListResult({ id, onSelect }: { id: string; onSelect: (name?: string) => void }) {
  const { t } = useTranslation()
  const [list, setList] = useState<Event>()
  const [isFetching, setIsFetching] = useState(true)

  useEffect(() => {
    let cancelled = false
    const address = parseListAddress(id)
    if (!address) return
    client
      .fetchPeopleList(address, (event) => {
        if (!cancelled) setList(event)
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
    <ResultItem onSelect={() => onSelect(isFollowList ? undefined : title)}>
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
