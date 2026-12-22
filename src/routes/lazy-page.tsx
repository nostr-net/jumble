import LoadFailed from '@/components/LoadFailed'
import { lazyComponent } from '@/lib/lazy-component'
import { useSecondaryPage } from '@/PageManager'
import { TPageRef } from '@/types'
import { ComponentType } from 'react'

type TPageProps = { index?: number }

/** A page whose code is fetched when it is first opened. */
export function lazyPage(load: () => Promise<{ default: ComponentType<any> }>) {
  return lazyComponent<TPageProps, TPageRef>(
    load,
    () => <div className="h-full min-h-screen" aria-busy="true" />,
    // Only secondary pages have an index, and with it a page to go back to.
    ({ index }, retry) =>
      index === undefined ? (
        <LoadFailed onRetry={retry} canReload />
      ) : (
        <SecondaryPageFailed onRetry={retry} />
      )
  )
}

function SecondaryPageFailed({ onRetry }: { onRetry: () => void }) {
  // Deck columns have their own page stack, apart from the browser's history.
  const { pop } = useSecondaryPage()
  return <LoadFailed onRetry={onRetry} onBack={() => pop()} canReload />
}
