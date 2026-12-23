import MobileMeDrawerButton from '@/components/MobileMeDrawerButton'
import { TitlebarSlot } from '@/components/Titlebar'
import { usePrimaryPage } from '@/PageManager'
import { FeedSummaryScope } from '@/components/FeedSummary'
import { Button } from '@/components/ui/button'
import PrimaryPageLayout from '@/layouts/PrimaryPageLayout'
import { useCurrentRelays } from '@/providers/CurrentRelaysProvider'
import { useFeed } from '@/providers/FeedProvider'
import { useNostr } from '@/providers/NostrProvider'
import { TPageRef } from '@/types'
import { Info, LogIn, Search, Sparkles } from 'lucide-react'
import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'
import FeedButton from './FeedButton'
import FeedContent from './FeedContent'

const NoteListPage = forwardRef<TPageRef>((_, ref) => {
  const { t } = useTranslation()
  const { addRelayUrls, removeRelayUrls } = useCurrentRelays()
  const layoutRef = useRef<TPageRef>(null)
  const { feedInfo, relayUrls, isReady } = useFeed()
  const [showRelayDetails, setShowRelayDetails] = useState(false)

  useImperativeHandle(ref, () => layoutRef.current as TPageRef)

  useEffect(() => {
    if (layoutRef.current) {
      layoutRef.current.scrollToTop('instant')
    }
  }, [JSON.stringify(relayUrls), feedInfo])

  useLayoutEffect(() => {
    if (relayUrls.length) {
      addRelayUrls(relayUrls)
      return () => {
        removeRelayUrls(relayUrls)
      }
    }
  }, [relayUrls])

  let content: React.ReactNode
  if (!isReady) {
    content = (
      <div className="text-muted-foreground pt-3 text-center text-sm">{t('loading...')}</div>
    )
  } else if (!feedInfo) {
    content = <WelcomeGuide />
  } else {
    content = <FeedContent showRelayDetails={showRelayDetails} />
  }

  const showInfoToggle = feedInfo?.feedType === 'relay' && !!feedInfo.id
  const infoToggle = showInfoToggle ? (
    <Button
      variant="toggle"
      size="titlebar-icon"
      aria-pressed={showRelayDetails}
      onClick={(e) => {
        e.stopPropagation()
        setShowRelayDetails((show) => !show)
        if (!showRelayDetails) {
          layoutRef?.current?.scrollToTop('smooth')
        }
      }}
    >
      <Info />
    </Button>
  ) : null

  return (
    <PrimaryPageLayout
      canvas
      pageName="home"
      ref={layoutRef}
      tabsInTitlebar
      titlebar={
        <div className="flex h-full items-center">
          <FeedButton className="min-w-0" />
          <TitlebarSlot />
          {infoToggle}
        </div>
      }
      mobileTitlebar={
        <div className="flex h-full items-center">
          <MobileMeDrawerButton />
          <FeedButton className="ms-1 min-w-0" compact />
          <TitlebarSlot />
          {infoToggle}
        </div>
      }
      displayScrollToTopButton
    >
      <FeedSummaryScope>{content}</FeedSummaryScope>
    </PrimaryPageLayout>
  )
})
NoteListPage.displayName = 'NoteListPage'
export default NoteListPage

function WelcomeGuide() {
  const { t } = useTranslation()
  const { navigate } = usePrimaryPage()
  const { checkLogin } = useNostr()

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="space-y-2">
        <div className="flex w-full items-center justify-center gap-2">
          <Sparkles className="text-zap" />
          <h2 className="text-2xl font-bold">{t('Welcome to Jumble')}</h2>
          <Sparkles className="text-zap" />
        </div>
        <p className="text-muted-foreground max-w-md">
          {t(
            'Jumble is a client focused on browsing relays. Get started by exploring interesting relays or login to view your following feed.'
          )}
        </p>
      </div>

      <div className="flex w-full max-w-md flex-col gap-3 sm:flex-row">
        <Button size="lg" className="w-full" onClick={() => navigate('search')}>
          <Search className="size-5" />
          {t('Explore')}
        </Button>

        <Button size="lg" className="w-full" variant="outline" onClick={() => checkLogin()}>
          <LogIn className="size-5" />
          {t('Login')}
        </Button>
      </div>
    </div>
  )
}
