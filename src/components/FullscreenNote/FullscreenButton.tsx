import { useSetAtom } from 'jotai'
import { Maximize2, Minimize2 } from 'lucide-react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'
import { FullscreenContext, fullscreenNoteAtom } from './state'

/** Opens the note in full screen, or leaves full screen when already there. */
export default function FullscreenButton({ path }: { path: string }) {
  const { t } = useTranslation()
  const isFullscreen = useContext(FullscreenContext)
  const setFullscreenNote = useSetAtom(fullscreenNoteAtom)
  const label = t(isFullscreen ? 'Exit full screen' : 'Full screen')

  return (
    <Button
      variant="ghost"
      size="titlebar-icon"
      title={label}
      aria-label={label}
      onClick={() => setFullscreenNote(isFullscreen ? null : path)}
    >
      {isFullscreen ? <Minimize2 /> : <Maximize2 />}
    </Button>
  )
}
