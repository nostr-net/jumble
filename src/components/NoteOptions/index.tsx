import { useMountOnOpen } from '@/hooks/useMountOnOpen'
import { useScreenSize } from '@/providers/ScreenSizeProvider'
import { Ellipsis } from 'lucide-react'
import { Event } from 'nostr-tools'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DesktopMenu } from './DesktopMenu'
import { MobileMenu } from './MobileMenu'
import RawEventDialog from './RawEventDialog'
import ReportDialog from './ReportDialog'
import { SubMenuAction, TMenuActionsProps } from './useMenuActions'

export default function NoteOptions({ event, className }: { event: Event; className?: string }) {
  const { t } = useTranslation()
  const { isSmallScreen } = useScreenSize()
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const [isRawEventDialogOpen, setIsRawEventDialogOpen] = useState(false)
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [showSubMenu, setShowSubMenu] = useState(false)
  const [activeSubMenu, setActiveSubMenu] = useState<SubMenuAction[]>([])
  const [subMenuTitle, setSubMenuTitle] = useState('')
  const mountRawEventDialog = useMountOnOpen(isRawEventDialogOpen)
  const mountReportDialog = useMountOnOpen(isReportDialogOpen)

  const closeDrawer = () => {
    setIsDrawerOpen(false)
    setShowSubMenu(false)
  }

  const goBackToMainMenu = () => {
    setShowSubMenu(false)
  }

  const showSubMenuActions = (subMenu: SubMenuAction[], title: string) => {
    setActiveSubMenu(subMenu)
    setSubMenuTitle(title)
    setShowSubMenu(true)
  }

  const actionProps: TMenuActionsProps = {
    event,
    menuTriggerRef,
    closeDrawer,
    showSubMenuActions,
    setIsRawEventDialogOpen,
    setIsReportDialogOpen,
    isSmallScreen
  }

  const trigger = (
    <button
      ref={menuTriggerRef}
      type="button"
      aria-label={t('Options')}
      className="text-muted-foreground hover:text-foreground flex h-full cursor-pointer items-center ps-2"
      onClick={() => setIsDrawerOpen(true)}
    >
      <Ellipsis aria-hidden="true" />
    </button>
  )

  return (
    <div className={className}>
      {isSmallScreen ? (
        <MobileMenu
          actionProps={actionProps}
          trigger={trigger}
          isDrawerOpen={isDrawerOpen}
          setIsDrawerOpen={setIsDrawerOpen}
          showSubMenu={showSubMenu}
          activeSubMenu={activeSubMenu}
          subMenuTitle={subMenuTitle}
          closeDrawer={closeDrawer}
          goBackToMainMenu={goBackToMainMenu}
        />
      ) : (
        <DesktopMenu actionProps={actionProps} trigger={trigger} />
      )}

      {mountRawEventDialog && (
        <RawEventDialog
          event={event}
          isOpen={isRawEventDialogOpen}
          onClose={() => setIsRawEventDialogOpen(false)}
        />
      )}
      {mountReportDialog && (
        <ReportDialog
          event={event}
          isOpen={isReportDialogOpen}
          closeDialog={() => setIsReportDialogOpen(false)}
        />
      )}
    </div>
  )
}
