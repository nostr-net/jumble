import { IS_COMMUNITY_MODE, COMMUNITY_RELAY_SETS, COMMUNITY_RELAYS } from '@/constants'
import { getFollowPackInfoFromEvent } from '@/lib/event-metadata'
import { toRelaySettings } from '@/lib/link'
import { simplifyUrl } from '@/lib/url'
import { cn } from '@/lib/utils'
import { SecondaryPageLink } from '@/PageManager'
import { useFavoriteRelays } from '@/providers/FavoriteRelaysProvider'
import { useFeed } from '@/providers/FeedProvider'
import { useNostr } from '@/providers/NostrProvider'
import { usePinnedUsers } from '@/providers/PinnedUsersProvider'
import client from '@/services/client.service'
import storage from '@/services/local-storage.service'
import { Hash, List, Plus, Settings2, Star, UsersRound, X } from 'lucide-react'
import { nip19 } from 'nostr-tools'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ClickableCard from '../ClickableCard'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import RelayIcon from '../RelayIcon'
import RelaySetCard from '../RelaySetCard'
import FeedSourcePicker from './FeedSourcePicker'

export default function FeedSwitcher({ close }: { close?: () => void }) {
  const { t } = useTranslation()
  const { pubkey } = useNostr()
  const { relaySets, favoriteRelays } = useFavoriteRelays()
  const { feedInfo, switchFeed } = useFeed()
  const { pinnedPubkeySet } = usePinnedUsers()
  const filteredRelaySets = useMemo(() => {
    return relaySets.filter((set) => set.relayUrls.length > 0)
  }, [relaySets])
  const hasRelays = filteredRelaySets.length > 0 || favoriteRelays.length > 0
  const [savedHashtags, setSavedHashtags] = useState<string[]>(storage.getSavedHashtags())
  const [newHashtag, setNewHashtag] = useState('')
  const [showHashtagInput, setShowHashtagInput] = useState(false)

  const handleAddHashtag = () => {
    if (!newHashtag.trim()) return
    setSavedHashtags([...storage.addSavedHashtag(newHashtag)])
    setNewHashtag('')
    setShowHashtagInput(false)
  }

  const handleRemoveHashtag = (hashtag: string) => {
    setSavedHashtags(storage.removeSavedHashtag(hashtag))
  }

  if (IS_COMMUNITY_MODE) {
    return (
      <div className="space-y-1.5">
        {COMMUNITY_RELAY_SETS.map((set) => (
          <RelaySetCard
            key={set.id}
            relaySet={set}
            select={feedInfo?.feedType === 'relays' && set.id === feedInfo.id}
            onSelectChange={(select) => {
              if (!select) return
              switchFeed('relays', { activeRelaySetId: set.id })
              close?.()
            }}
          />
        ))}
        {COMMUNITY_RELAYS.map((relay) => (
          <FeedSwitcherItem
            key={relay}
            isActive={feedInfo?.feedType === 'relay' && feedInfo.id === relay}
            onClick={() => {
              switchFeed('relay', { relay })
              close?.()
            }}
          >
            <div className="flex w-full items-center gap-3">
              <RelayIcon url={relay} className="shrink-0" />
              <div className="w-0 flex-1 truncate">{simplifyUrl(relay)}</div>
            </div>
          </FeedSwitcherItem>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <FeedSourcePicker close={close} />

      {/* Personal Feeds Section */}
      <div className="space-y-2">
        <SectionHeader title={t('Personal Feeds')} />
        <div className="space-y-1.5">
          <FeedSwitcherItem
            isActive={feedInfo?.feedType === 'following'}
            disabled={!pubkey}
            onClick={() => {
              if (!pubkey) return
              switchFeed('following', { pubkey })
              close?.()
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex size-6 shrink-0 items-center justify-center">
                <UsersRound className="size-5" />
              </div>
              <div className="flex-1">{t('Following')}</div>
            </div>
          </FeedSwitcherItem>

          <FeedSwitcherItem
            isActive={feedInfo?.feedType === 'pinned'}
            disabled={!pubkey || pinnedPubkeySet.size === 0}
            onClick={() => {
              if (!pubkey) return
              switchFeed('pinned', { pubkey })
              close?.()
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex size-6 shrink-0 items-center justify-center">
                <Star className="size-5" />
              </div>
              <div className="flex-1">{t('Special Follow')}</div>
            </div>
          </FeedSwitcherItem>
        </div>
      </div>

      {/* Hashtag Feeds Section */}
      <div className="space-y-2">
        <SectionHeader
          title={t('Hashtags')}
          action={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowHashtagInput(!showHashtagInput)}
              className="h-7 px-2"
            >
              <Plus className="size-4" />
            </Button>
          }
        />
        {showHashtagInput && (
          <div className="flex gap-2">
            <Input
              placeholder={t('Enter hashtag...')}
              value={newHashtag}
              onChange={(e) => setNewHashtag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleAddHashtag()
                } else if (e.key === 'Escape') {
                  setShowHashtagInput(false)
                  setNewHashtag('')
                }
              }}
              autoFocus
              className="flex-1"
            />
            <Button onClick={handleAddHashtag} size="sm">
              {t('Add')}
            </Button>
          </div>
        )}
        {savedHashtags.length > 0 && (
          <div className="space-y-1.5">
            {savedHashtags.map((hashtag) => (
              <FeedSwitcherItem
                key={hashtag}
                isActive={feedInfo?.feedType === 'hashtag' && feedInfo.hashtag === hashtag}
                onClick={() => {
                  switchFeed('hashtag', { hashtag })
                  close?.()
                }}
                controls={
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveHashtag(hashtag)}
                    className="h-7 w-7 p-0"
                  >
                    <X className="size-4" />
                  </Button>
                }
              >
                <div className="flex w-full items-center gap-3">
                  <div className="flex size-6 shrink-0 items-center justify-center">
                    <Hash className="size-5" />
                  </div>
                  <div className="w-0 flex-1 truncate" dir="auto">
                    #{hashtag}
                  </div>
                </div>
              </FeedSwitcherItem>
            ))}
          </div>
        )}
      </div>

      {/* Relay Feeds Section */}
      {hasRelays && (
        <div className="space-y-2">
          <SectionHeader
            title={t('Relay Feeds')}
            action={
              <SecondaryPageLink
                to={toRelaySettings()}
                className="text-primary hover:text-primary-hover flex items-center gap-1 text-xs font-medium transition-colors"
                onClick={() => close?.()}
              >
                <Settings2 className="size-3" />
                {t('edit')}
              </SecondaryPageLink>
            }
          />
          <div className="space-y-1.5">
            {filteredRelaySets.map((set) => (
              <RelaySetCard
                key={set.id}
                relaySet={set}
                select={feedInfo?.feedType === 'relays' && set.id === feedInfo.id}
                onSelectChange={(select) => {
                  if (!select) return
                  switchFeed('relays', { activeRelaySetId: set.id })
                  close?.()
                }}
              />
            ))}
            {favoriteRelays.map((relay) => (
              <FeedSwitcherItem
                key={relay}
                isActive={feedInfo?.feedType === 'relay' && feedInfo.id === relay}
                onClick={() => {
                  switchFeed('relay', { relay })
                  close?.()
                }}
              >
                <div className="flex w-full items-center gap-3">
                  <RelayIcon url={relay} className="shrink-0" />
                  <div className="w-0 flex-1 truncate">{simplifyUrl(relay)}</div>
                </div>
              </FeedSwitcherItem>
            ))}
          </div>
        </div>
      )}

      {/* Last, because it appears once the relays have answered */}
      {pubkey && <PeopleListsSection key={pubkey} pubkey={pubkey} close={close} />}
    </div>
  )
}

type TPeopleListItem = { id: string; title: string; count: number }

function PeopleListsSection({ pubkey, close }: { pubkey: string; close?: () => void }) {
  const { t } = useTranslation()
  const { feedInfo, switchFeed } = useFeed()
  const [lists, setLists] = useState<TPeopleListItem[]>([])

  useEffect(() => {
    let cancelled = false
    client
      .fetchPeopleLists(pubkey)
      .then((events) => {
        if (cancelled) return
        const items = events.map((event): TPeopleListItem => {
          const { title, pubkeys } = getFollowPackInfoFromEvent(event)
          const identifier = event.tags.find(([name]) => name === 'd')?.[1] ?? ''
          return {
            id: nip19.naddrEncode({ kind: event.kind, pubkey, identifier }),
            title,
            count: pubkeys.length
          }
        })
        setLists(
          items.filter(({ count }) => count > 0).sort((a, b) => a.title.localeCompare(b.title))
        )
      })
      .catch((error) => console.error('Failed to fetch lists:', error))
    return () => {
      cancelled = true
    }
  }, [pubkey])

  if (!lists.length) return null

  return (
    <div className="space-y-2">
      <SectionHeader title={t('Lists')} />
      <div className="space-y-1.5">
        {lists.map(({ id, title, count }) => (
          <FeedSwitcherItem
            key={id}
            isActive={feedInfo?.feedType === 'list' && feedInfo.id === id}
            onClick={() => {
              switchFeed('list', { listId: id, name: title })
              close?.()
            }}
          >
            <div className="flex w-full items-center gap-3">
              <div className="flex size-6 shrink-0 items-center justify-center">
                <List className="size-5" />
              </div>
              <div className="w-0 flex-1 truncate" dir="auto">
                {title}
              </div>
              <div className="text-muted-foreground shrink-0 text-xs">
                {t('n users', { count })}
              </div>
            </div>
          </FeedSwitcherItem>
        ))}
      </div>
    </div>
  )
}

function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 py-1">
      <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
        {title}
      </h3>
      {action}
    </div>
  )
}

function FeedSwitcherItem({
  children,
  isActive,
  disabled,
  onClick,
  controls
}: {
  children: React.ReactNode
  isActive: boolean
  disabled?: boolean
  onClick: () => void
  controls?: React.ReactNode
}) {
  return (
    <ClickableCard
      className={cn(
        'group relative w-full rounded-lg border px-3 py-2.5 transition-all duration-200',
        disabled && 'pointer-events-none opacity-50',
        isActive
          ? 'border-primary bg-primary/5 shadow-xs'
          : 'clickable border-border hover:border-primary/50 hover:bg-accent/50'
      )}
      onClick={() => {
        if (disabled) return
        onClick()
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          aria-pressed={isActive}
          className="focus-visible:ring-ring min-w-0 flex-1 rounded-sm font-medium outline-hidden focus-visible:ring-2"
          // The card ignores clicks on controls inside it, so this one handles its own.
          onClick={() => {
            if (!disabled) onClick()
          }}
          onKeyDown={(event) => {
            if (disabled || (event.key !== 'Enter' && event.key !== ' ')) return
            event.preventDefault()
            onClick()
          }}
        >
          {children}
        </div>
        {controls}
      </div>
    </ClickableCard>
  )
}
