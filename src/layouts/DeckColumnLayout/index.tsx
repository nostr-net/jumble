import { getScrollBehavior } from '@/lib/motion'
import { usePageScrollRestoration } from '@/hooks/usePageScrollRestoration'
import ScrollToTopButton from '@/components/ScrollToTopButton'
import { Titlebar, TitlebarSlotProvider } from '@/components/Titlebar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { DeepBrowsingProvider } from '@/providers/DeepBrowsingProvider'
import { PageActiveContext } from '@/providers/PageActiveProvider'
import { ScrollAreaProvider } from '@/providers/ScrollAreaProvider'
import { TPageRef } from '@/types'
import { forwardRef, useImperativeHandle, useRef } from 'react'

const DeckColumnLayout = forwardRef<
  TPageRef,
  {
    titlebar: React.ReactNode
    active: boolean
    children: React.ReactNode
  }
>(function DeckColumnLayout({ titlebar, active, children }, ref) {
  const scrollAreaRef = useRef<HTMLDivElement>(null)

  usePageScrollRestoration({ active, windowScroll: false, scrollAreaRef })

  useImperativeHandle(
    ref,
    () => ({
      scrollToTop: (behavior: ScrollBehavior = 'smooth') => {
        scrollAreaRef.current?.scrollTo({ top: 0, behavior: getScrollBehavior(behavior) })
      }
    }),
    []
  )

  return (
    <PageActiveContext.Provider value={active}>
      <DeepBrowsingProvider active={active} scrollAreaRef={scrollAreaRef}>
        <ScrollAreaProvider scrollAreaRef={scrollAreaRef}>
          <ScrollArea
            className="bg-surface-background h-full overflow-auto [--sticky-top:3rem]"
            scrollBarClassName="z-30 pt-12"
            ref={scrollAreaRef}
          >
            <TitlebarSlotProvider>
              <Titlebar className="p-1">{titlebar}</Titlebar>
              {children}
            </TitlebarSlotProvider>
            <div className="h-4" />
          </ScrollArea>
          <ScrollToTopButton scrollAreaRef={scrollAreaRef} />
        </ScrollAreaProvider>
      </DeepBrowsingProvider>
    </PageActiveContext.Provider>
  )
})
export default DeckColumnLayout
