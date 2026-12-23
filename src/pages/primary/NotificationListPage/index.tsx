import MobileMeDrawerButton from '@/components/MobileMeDrawerButton'
import NotificationList from '@/components/NotificationList'
import { TitlebarSlot } from '@/components/Titlebar'
import { Button } from '@/components/ui/button'
import PrimaryPageLayout from '@/layouts/PrimaryPageLayout'
import { useNotificationUserPreference } from '@/providers/NotificationUserPreferenceProvider'
import { useNarrowLayout } from '@/providers/ColumnLayoutProvider'
import { TPageRef } from '@/types'
import { BellIcon } from '@phosphor-icons/react'
import { Eye, EyeOff } from 'lucide-react'
import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'

const NotificationListPage = forwardRef<TPageRef>((_, ref) => {
  const { t } = useTranslation()
  return (
    <PrimaryPageLayout
      canvas
      ref={ref}
      pageName="notifications"
      tabsInTitlebar
      titlebar={
        <div className="flex h-full items-center">
          <div className="flex min-w-0 items-center gap-2 ps-3 pe-1">
            <BellIcon />
            <div className="truncate text-lg font-semibold">{t('Notifications')}</div>
          </div>
          <TitlebarSlot />
          <HideUnrelatedNotificationsToggle />
        </div>
      }
      mobileTitlebar={
        <div className="flex h-full items-center">
          <MobileMeDrawerButton />
          <div className="min-w-0 truncate ps-1 text-lg font-semibold">{t('Notifications')}</div>
          <TitlebarSlot />
          <HideUnrelatedNotificationsToggle />
        </div>
      }
      displayScrollToTopButton
    >
      <NotificationList />
    </PrimaryPageLayout>
  )
})
NotificationListPage.displayName = 'NotificationListPage'
export default NotificationListPage

function HideUnrelatedNotificationsToggle() {
  const { t } = useTranslation()
  const narrow = useNarrowLayout()
  const { hideIndirect, updateHideIndirect } = useNotificationUserPreference()

  return (
    <Button
      variant="toggle"
      size={narrow ? 'titlebar-icon' : 'default'}
      aria-pressed={hideIndirect}
      aria-label={t('Hide indirect')}
      title={hideIndirect ? t('Indirect notifications hidden') : t('Indirect notifications shown')}
      className={narrow ? undefined : 'h-10 shrink-0 rounded-xl px-3 [&_svg]:size-5'}
      onClick={() => updateHideIndirect(!hideIndirect)}
    >
      {hideIndirect ? <EyeOff /> : <Eye />}
      {!narrow && t('Hide indirect')}
    </Button>
  )
}
