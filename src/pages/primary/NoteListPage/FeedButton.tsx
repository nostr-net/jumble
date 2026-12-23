import FeedSwitcher from '@/components/FeedSwitcher'
import RelayIcon from '@/components/RelayIcon'
import { SimpleUsername } from '@/components/Username'
import { Modal, ModalContent } from '@/components/ui/modal'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { COMMUNITY_RELAY_SETS, COMMUNITY_RELAYS, IS_COMMUNITY_MODE } from '@/constants'
import { getFeedFilter, parseListAddress } from '@/lib/feed-source'
import { simplifyUrl } from '@/lib/url'
import { cn } from '@/lib/utils'
import { useNarrowLayout } from '@/providers/ColumnLayoutProvider'
import { useFavoriteRelays } from '@/providers/FavoriteRelaysProvider'
import { useFeed } from '@/providers/FeedProvider'
import { useScreenSize } from '@/providers/ScreenSizeProvider'
import {
  ChevronDown,
  FolderClosed,
  Hash,
  List,
  ListFilter,
  Server,
  Star,
  UserRound,
  UsersRound
} from 'lucide-react'
import { kinds } from 'nostr-tools'
import { TFeedFilter } from '@/types'
import { forwardRef, Fragment, HTMLAttributes, ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

export default function FeedButton({
  className,
  compact = false
}: {
  className?: string
  compact?: boolean
}) {
  const { isSmallScreen } = useScreenSize()
  const [open, setOpen] = useState(false)

  if (IS_COMMUNITY_MODE && COMMUNITY_RELAY_SETS.length + COMMUNITY_RELAYS.length <= 1) {
    return <FeedSwitcherTrigger className={className} compact={compact} />
  }

  if (isSmallScreen) {
    return (
      <>
        <FeedSwitcherTrigger
          className={className}
          compact={compact}
          onClick={() => setOpen(true)}
        />
        <Modal open={open} onOpenChange={setOpen}>
          <ModalContent className="max-h-[85vh]">
            <div
              className="flex-1 overflow-y-auto overscroll-contain px-4 py-3"
              style={{
                touchAction: 'pan-y',
                WebkitOverflowScrolling: 'touch'
              }}
            >
              <FeedSwitcher close={() => setOpen(false)} />
            </div>
          </ModalContent>
        </Modal>
      </>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <FeedSwitcherTrigger className={className} compact={compact} />
      </PopoverTrigger>
      <PopoverContent sideOffset={0} side="bottom" className="w-[400px] overflow-hidden p-0">
        <div
          className="max-h-[calc(100vh-16rem)] overflow-y-auto overscroll-contain px-4 py-3"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          <FeedSwitcher close={() => setOpen(false)} />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function PersonTitle({ pubkey, suffix }: { pubkey: string; suffix?: string }) {
  return (
    <div className="flex items-center gap-1">
      <SimpleUsername userId={pubkey} className="truncate" skeletonClassName="h-4" />
      {suffix && <span className="shrink-0">{suffix}</span>}
    </div>
  )
}

/**
 * Names each group of a filter by its first entry, except hashtags, which are short.
 * Everything is inline, so a narrow column cuts the line off at its end.
 */
function FilterTitle({ filter }: { filter: TFeedFilter }) {
  const { t } = useTranslation()
  const { hashtags, pubkeys, lists, relays } = filter
  const parts: ReactNode[] = []

  if (hashtags.length) {
    parts.push(<bdi>{hashtags.map((hashtag) => `#${hashtag}`).join(' ')}</bdi>)
  }
  const more = (count: number) => (count > 1 ? ` +${count - 1}` : '')
  const peopleCount = pubkeys.length + lists.length
  if (peopleCount) {
    const address = pubkeys.length ? null : parseListAddress(lists[0].id)
    const isFollowList = address?.kind === kinds.Contacts
    const person = pubkeys[0] ?? (isFollowList ? address.pubkey : undefined)
    parts.push(
      <>
        {person ? (
          <SimpleUsername userId={person} className="inline" withoutSkeleton />
        ) : (
          <bdi>{lists[0].name || address?.identifier}</bdi>
        )}
        {isFollowList && ` (${t('Following')})`}
        {more(peopleCount)}
      </>
    )
  }
  if (relays.length) {
    parts.push(
      <>
        <bdi>{simplifyUrl(relays[0])}</bdi>
        {more(relays.length)}
      </>
    )
  }

  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && ' · '}
      {part}
    </Fragment>
  ))
}

const FeedSwitcherTrigger = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & { compact?: boolean }
>(({ className, compact = false, ...props }, ref) => {
  const { t } = useTranslation()
  const { feedInfo, relayUrls } = useFeed()
  const { relaySets } = useFavoriteRelays()
  // The titlebar also holds the tabs and filters; the name needs the room more than its icon.
  const narrow = useNarrowLayout()
  const activeRelaySet = useMemo(() => {
    return feedInfo?.feedType === 'relays' && feedInfo.id
      ? (relaySets.find((set) => set.id === feedInfo.id) ??
          COMMUNITY_RELAY_SETS.find((set) => set.id === feedInfo.id))
      : undefined
  }, [feedInfo, relaySets])
  const title = useMemo(() => {
    if (feedInfo?.feedType === 'following') {
      return t('Following')
    }
    if (feedInfo?.feedType === 'pinned') {
      return t('Special Follow')
    }
    if (feedInfo?.feedType === 'hashtag') {
      return `#${feedInfo.hashtag ?? ''}`
    }
    if (feedInfo?.feedType === 'people' && feedInfo.pubkeys?.length) {
      const [first, ...others] = feedInfo.pubkeys
      return <PersonTitle pubkey={first} suffix={others.length ? `+${others.length}` : undefined} />
    }
    if (feedInfo?.feedType === 'list' && feedInfo.id) {
      const address = parseListAddress(feedInfo.id)
      return address?.kind === kinds.Contacts ? (
        <PersonTitle pubkey={address.pubkey} suffix={`· ${t('Following')}`} />
      ) : (
        feedInfo.name || address?.identifier
      )
    }
    if (feedInfo?.feedType === 'filter') {
      return <FilterTitle filter={getFeedFilter(feedInfo)} />
    }
    if (relayUrls.length === 0) {
      return t('Choose a feed')
    }
    if (feedInfo?.feedType === 'relay') {
      return simplifyUrl(feedInfo?.id ?? '')
    }
    if (feedInfo?.feedType === 'relays') {
      return feedInfo.name ?? activeRelaySet?.name ?? activeRelaySet?.id
    }
  }, [feedInfo, activeRelaySet, relayUrls, t])

  const icon = useMemo(() => {
    if (feedInfo?.feedType === 'relay' && feedInfo.id) {
      return <RelayIcon url={feedInfo.id} />
    }

    const Inner = () => {
      if (feedInfo?.feedType === 'following')
        return <UsersRound className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'pinned') return <Star className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'hashtag') return <Hash className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'people')
        return <UserRound className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'list') return <List className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'filter')
        return <ListFilter className={compact ? 'size-3.5!' : ''} />
      if (feedInfo?.feedType === 'relays')
        return <FolderClosed className={compact ? 'size-3.5!' : ''} />
      return <Server className={compact ? 'size-3.5!' : ''} />
    }

    if (compact) {
      return (
        <div className="flex items-center ps-1.5">
          <Inner />
        </div>
      )
    }

    return <Inner />
  }, [feedInfo, compact])

  const clickable = !IS_COMMUNITY_MODE || COMMUNITY_RELAY_SETS.length + COMMUNITY_RELAYS.length > 1

  return (
    <div
      className={cn(
        'clickable flex items-center',
        compact ? 'bg-card h-8 gap-1.5 rounded-full px-2.5' : 'h-full rounded-xl px-3',
        !compact && (narrow ? 'gap-1' : 'gap-2'),
        !clickable && 'cursor-default!',
        className
      )}
      ref={ref}
      {...props}
    >
      {!narrow && <div className="shrink-0">{icon}</div>}
      <div
        className={cn(
          'truncate font-semibold',
          compact ? 'text-sm' : narrow ? 'text-[0.9375rem]' : 'text-lg'
        )}
      >
        {title}
      </div>
      {clickable && <ChevronDown className={compact ? 'size-3!' : ''} />}
    </div>
  )
})
