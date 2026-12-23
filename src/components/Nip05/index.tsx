import { Skeleton } from '@/components/ui/skeleton'
import { useFetchProfile } from '@/hooks'
import { useFetchNip05 } from '@/hooks/useFetchNip05'
import { toNoteList } from '@/lib/link'
import { cn } from '@/lib/utils'
import { SecondaryPageLink } from '@/PageManager'
import { BadgeAlert, BadgeCheck } from 'lucide-react'
import { Favicon } from '../Favicon'

export default function Nip05({
  pubkey,
  append,
  iconOnly = false,
  className
}: {
  pubkey: string
  append?: string
  /** For narrow columns: whether it is verified, with the address as a tooltip. */
  iconOnly?: boolean
  className?: string
}) {
  const { profile } = useFetchProfile(pubkey)
  const { nip05IsVerified, nip05Name, nip05Domain, isFetching } = useFetchNip05(
    profile?.nip05,
    pubkey
  )

  if (isFetching) {
    return (
      <div className="flex items-center py-1">
        <Skeleton className="h-3 w-16" />
      </div>
    )
  }

  if (!profile?.nip05 || !nip05Name || !nip05Domain) return null

  const icon = nip05IsVerified ? (
    <Favicon
      domain={nip05Domain}
      className="h-3.5 w-3.5 shrink-0 rounded-full"
      fallback={<BadgeCheck className="text-primary shrink-0" />}
    />
  ) : (
    <BadgeAlert className="text-muted-foreground shrink-0" />
  )

  if (iconOnly) {
    return (
      <div
        className={cn('flex shrink-0 items-center [&_svg]:size-3.5!', className)}
        title={nip05Name === '_' ? nip05Domain : `${nip05Name}@${nip05Domain}`}
      >
        {icon}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'flex items-center gap-1 truncate [&_svg]:size-3.5! [&_svg]:shrink-0',
        className
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {nip05Name !== '_' ? (
        <span className="text-muted-foreground truncate text-sm">@{nip05Name}</span>
      ) : null}
      {icon}
      <SecondaryPageLink
        to={toNoteList({ domain: nip05Domain })}
        className={`truncate text-sm hover:underline ${nip05IsVerified ? 'text-primary' : 'text-muted-foreground'}`}
      >
        {nip05Domain}
      </SecondaryPageLink>
      {append && <span className="text-muted-foreground truncate text-sm">{append}</span>}
    </div>
  )
}
