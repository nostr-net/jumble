import App from './App'
import { preloadPostEditor } from './components/PostEditor'
import { runAfterFirstPaint } from './lib/idle'
import { isAndroid } from './lib/platform'
import { ErrorBoundary } from './components/ErrorBoundary'
import i18n, { i18nReady } from './i18n'
import { startNativeLocalStorageBackup } from './lib/native-local-storage'
import blossomCache from './services/blossom-cache.service'
import indexedDb from './services/indexed-db.service'
import storage from './services/local-storage.service'
import mediaSize from './services/media-size.service'
import postDraftService from './services/post-draft.service'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { toast } from 'sonner'

export async function startApplication() {
  // Not awaited: an image shown before this finishes only reserves less exact space.
  void mediaSize.init().catch((error) => {
    console.warn('[main] media sizes init failed:', error)
  })
  await Promise.all([
    i18nReady,
    storage.hydrate().catch((error) => {
      if (isAndroid()) throw error
      console.error('[main] storage hydrate failed:', error)
    })
  ])

  startNativeLocalStorageBackup()

  const root = createRoot(document.getElementById('root')!)
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  )

  // These tasks are useful but do not affect the first interactive frame.
  runAfterFirstPaint(() => {
    // Tabs running different versions can't share the database.
    indexedDb.onVersionConflict((hasConflict) => {
      const id = 'database-version-conflict'
      if (!hasConflict) {
        toast.dismiss(id)
        return
      }
      toast.warning(i18n.t('Jumble was updated. Reload all open Jumble tabs to continue.'), {
        id,
        duration: Infinity,
        action: { label: i18n.t('Reload'), onClick: () => window.location.reload() }
      })
    })
    void postDraftService.init().catch((error) => {
      console.error('[main] post draft init failed:', error)
    })
    void blossomCache.init().catch((error) => {
      console.error('[main] blossom cache init failed:', error)
    })
    preloadPostEditor()
  })
}
