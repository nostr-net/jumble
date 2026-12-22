import { lazyComponent } from '@/lib/lazy-component'
import { Loader } from 'lucide-react'
import { ComponentProps, ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import LoadFailed from '../LoadFailed'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import type Editor from './Editor'

type TEditorProps = ComponentProps<typeof Editor>

const LOADING_DELAY_MS = 200

// The editor and its emoji data are among the largest parts of the app, and every
// note mounts one for replies. Load it when it is first opened.
const loadEditor = () => import('./Editor')
const LazyEditor = lazyComponent<TEditorProps>(
  loadEditor,
  (props) => <EditorLoading {...props} />,
  (props, retry) => (
    <EditorDialog {...props}>
      <LoadFailed onRetry={retry} />
    </EditorDialog>
  )
)

/** Fetches the editor ahead of time, so opening it doesn't wait for the network. */
export function preloadPostEditor() {
  loadEditor().catch(() => {
    // Opening the editor tries again.
  })
}

export default function PostEditor(props: TEditorProps) {
  const [wasOpened, setWasOpened] = useState(props.open)
  if (props.open && !wasOpened) setWasOpened(true)
  // Stays mounted once opened, so closing can animate.
  if (!wasOpened) return null

  return <LazyEditor {...props} />
}

function EditorLoading(props: TEditorProps) {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), LOADING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  // The editor is usually there already; don't flash a dialog before it.
  if (!isSlow) return null
  return (
    <EditorDialog {...props}>
      <Loader className="text-muted-foreground mx-auto my-6 animate-spin" />
    </EditorDialog>
  )
}

function EditorDialog({
  open,
  setOpen,
  children
}: Pick<TEditorProps, 'open' | 'setOpen'> & { children: ReactNode }) {
  const { t } = useTranslation()

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className="sr-only">{t('Loading...')}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  )
}
