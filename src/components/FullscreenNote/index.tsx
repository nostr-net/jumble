import { ColumnStackHost, useSecondaryPage } from '@/PageManager'
import { ColumnLayoutProvider } from '@/providers/ColumnLayoutProvider'
import modalManager from '@/services/modal-manager.service'
import { useAtom } from 'jotai'
import { useCallback, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { RemoveScrollBar } from 'react-remove-scroll-bar'
import { FullscreenContext, fullscreenNoteAtom } from './state'

/** Shows a note over the whole app, with a page stack of its own for links and replies. */
export default function FullscreenNote() {
  const [path, setPath] = useAtom(fullscreenNoteAtom)
  const close = useCallback(() => setPath(null), [setPath])

  if (!path) return null
  return createPortal(<FullscreenView key={path} path={path} onClose={close} />, document.body)
}

function FullscreenView({ path, onClose }: { path: string; onClose: () => void }) {
  const { t } = useTranslation()
  const viewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement
    viewRef.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div
      ref={viewRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Note')}
      tabIndex={-1}
      className="bg-surface-background animate-page-enter safe-area-x fixed inset-0 z-50 overscroll-contain pb-[env(safe-area-inset-bottom)] outline-hidden"
    >
      <RemoveScrollBar />
      <div className="mx-auto h-full max-w-4xl">
        <FullscreenContext.Provider value={true}>
          <ColumnLayoutProvider narrow={null}>
            <ColumnStackHost initialUrl={path} onExit={onClose}>
              <CloseControls onClose={onClose} />
            </ColumnStackHost>
          </ColumnLayoutProvider>
        </FullscreenContext.Provider>
      </div>
    </div>
  )
}

/** Back goes back one page, like anywhere else; Escape leaves full screen. */
function CloseControls({ onClose }: { onClose: () => void }) {
  const id = useId()
  const { pop, currentIndex } = useSecondaryPage()

  useEffect(() => {
    let isActive = true
    // Going back removes the registration, so every page registers again.
    modalManager.register(id, () => {
      if (isActive) pop()
    })
    return () => {
      isActive = false
      modalManager.unregister(id)
    }
  }, [id, pop, currentIndex])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Menus and dialogs above take the key first.
      if (event.key === 'Escape' && !event.defaultPrevented && modalManager.isTop(id)) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [id, onClose])

  return null
}
