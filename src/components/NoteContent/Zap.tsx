import Content from '@/components/Content'
import { getZapInfoFromEvent } from '@/lib/event-metadata'
import { formatAmount } from '@/lib/lightning'
import { toProfile } from '@/lib/link'
import { cn } from '@/lib/utils'
import { Zap as ZapIcon } from 'lucide-react'
import { Event } from 'nostr-tools'
import { useTranslation } from 'react-i18next'
import NavigableCard from '@/components/NavigableCard'
import ParentNotePreview from '../ParentNotePreview'
import { SimpleUserAvatar } from '../UserAvatar'
import { SimpleUsername } from '../Username'
import UnknownNote from './UnknownNote'

export default function Zap({ className, event }: { className?: string; event: Event }) {
  const { t } = useTranslation()
  const info = getZapInfoFromEvent(event)

  if (!info?.senderPubkey || info.amount <= 0) {
    return <UnknownNote className={className} event={event} />
  }
  const targetEventId = info.eventId

  const target = targetEventId ? (
    <ParentNotePreview eventId={targetEventId} label={t('Zap to')} />
  ) : (
    <NavigableCard
      className="bg-muted text-muted-foreground hover:text-foreground flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-full px-2 text-sm"
      to={toProfile(info.recipientPubkey)}
    >
      <div className="shrink-0">{t('Zap to')}</div>
      <SimpleUserAvatar className="shrink-0" userId={info.recipientPubkey} size="tiny" />
      <SimpleUsername
        userId={info.recipientPubkey}
        className="max-w-36 truncate font-medium"
        skeletonClassName="h-3"
      />
    </NavigableCard>
  )

  return (
    <div className={cn('space-y-2', className)}>
      {target}
      <div className="border-zap/40 bg-zap/10 rounded-lg border p-3">
        <div className="flex items-center gap-3">
          <div className="bg-zap/15 text-zap flex size-10 shrink-0 items-center justify-center rounded-full">
            <ZapIcon className="fill-zap size-5" />
          </div>
          <div className="text-zap flex items-baseline gap-1">
            <span className="text-lg font-semibold">{formatAmount(info.amount)}</span>
            <span className="text-sm font-medium">{t('sats')}</span>
          </div>
        </div>
        {info.comment && <Content className="mt-3" content={info.comment} />}
      </div>
    </div>
  )
}
