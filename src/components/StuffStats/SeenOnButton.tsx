import { useSecondaryPage } from '@/PageManager'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Modal, ModalContent } from '@/components/ui/modal'
import { useStuff } from '@/hooks/useStuff'
import { toRelay } from '@/lib/link'
import { simplifyUrl } from '@/lib/url'
import { useScreenSize } from '@/providers/ScreenSizeProvider'
import client from '@/services/client.service'
import { Server } from 'lucide-react'
import { Event } from 'nostr-tools'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import RelayIcon from '../RelayIcon'

export default function SeenOnButton({ stuff }: { stuff: Event | string }) {
  const { t } = useTranslation()
  const { isSmallScreen } = useScreenSize()
  const { push } = useSecondaryPage()
  const { event } = useStuff(stuff)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const eventId = event?.id

  // Rows mount as soon as the first relays answer; slower relays report later.
  const subscribe = useCallback(
    (listener: () => void) =>
      eventId ? client.subscribeSeenOn(eventId, listener) : () => undefined,
    [eventId]
  )
  const relayKey = useSyncExternalStore(subscribe, () =>
    eventId ? client.getSeenEventRelayUrls(eventId).join('\n') : ''
  )
  const relays = useMemo(() => (relayKey ? relayKey.split('\n') : []), [relayKey])

  const trigger = (
    <button
      className="text-muted-foreground disabled:text-muted-foreground/40 flex h-full cursor-pointer items-center gap-1 ps-3 enabled:hover:text-violet-400"
      title={t('Seen on')}
      disabled={relays.length === 0}
      onClick={() => {
        if (!event) return

        if (isSmallScreen) {
          setIsDrawerOpen(true)
        }
      }}
    >
      <Server />
      {relays.length > 0 && <div className="text-sm">{relays.length}</div>}
    </button>
  )

  if (relays.length === 0) {
    return trigger
  }

  if (isSmallScreen) {
    return (
      <>
        {trigger}
        <Modal open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
          <ModalContent title={t('Seen on')}>
            <div className="py-2">
              {relays.map((relay) => (
                <Button
                  className="w-full justify-start gap-4 p-6 text-lg"
                  variant="ghost"
                  key={relay}
                  onClick={() => {
                    setIsDrawerOpen(false)
                    setTimeout(() => {
                      push(toRelay(relay))
                    }, 50) // Timeout to allow the drawer to close before navigating
                  }}
                >
                  <RelayIcon url={relay} /> {simplifyUrl(relay)}
                </Button>
              ))}
            </div>
          </ModalContent>
        </Modal>
      </>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('Seen on')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {relays.map((relay) => (
          <DropdownMenuItem key={relay} onClick={() => push(toRelay(relay))} className="min-w-52">
            <RelayIcon url={relay} />
            {simplifyUrl(relay)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
