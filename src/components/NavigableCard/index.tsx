import ClickableCard from '@/components/ClickableCard'
import { FullscreenContext, fullscreenNoteAtom } from '@/components/FullscreenNote/state'
import { isElectron, isNative } from '@/lib/platform'
import { expectSecondClick } from '@/lib/second-click'
import { useSecondaryPage } from '@/PageManager'
import { useSetAtom } from 'jotai'
import { useContext, type ComponentPropsWithoutRef, type MouseEvent } from 'react'

type NavigableCardProps = Omit<
  ComponentPropsWithoutRef<typeof ClickableCard>,
  'onAuxClick' | 'onMouseDown'
> & {
  to?: string
  onNavigate?: () => void
}

export default function NavigableCard({ to, onClick, onNavigate, ...props }: NavigableCardProps) {
  const { push } = useSecondaryPage()
  const isFullscreen = useContext(FullscreenContext)
  const setFullscreenNote = useSetAtom(fullscreenNoteAtom)
  const newTabPath = !isElectron() && !isNative() ? to : undefined

  const openInNewTab = (event: MouseEvent, path: string) => {
    event.preventDefault()
    onNavigate?.()
    window.open(path, '_blank', 'noopener')
  }

  return (
    <ClickableCard
      {...props}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0) return
        const selection = window.getSelection()
        if (
          selection &&
          !selection.isCollapsed &&
          selection.getRangeAt(0).intersectsNode(event.currentTarget)
        ) {
          return
        }
        if (newTabPath && (event.metaKey || event.ctrlKey)) {
          openInNewTab(event, newTabPath)
          return
        }
        onNavigate?.()
        if (onClick) onClick(event)
        else if (to) push(to)
        // Open the note right away; a double click then expands it.
        if (to?.startsWith('/notes/') && !isFullscreen) {
          expectSecondClick(event, () => setFullscreenNote(to))
        }
      }}
      onMouseDown={
        newTabPath
          ? (event) => {
              // Middle-click outside a link can start browser autoscroll.
              if (event.button === 1) event.preventDefault()
            }
          : undefined
      }
      onAuxClick={
        newTabPath
          ? (event) => {
              if (event.button === 1 && !event.defaultPrevented) openInNewTab(event, newTabPath)
            }
          : undefined
      }
    />
  )
}
