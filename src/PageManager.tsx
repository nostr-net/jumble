import { getScrollBehavior } from '@/lib/motion'
import { useNativeNavigation } from './hooks/use-native-navigation'
import { useElementWidth } from './hooks/useElementWidth'
import Sidebar from '@/components/Sidebar'
import { cn } from '@/lib/utils'
import { CurrentRelaysProvider } from '@/providers/CurrentRelaysProvider'
import { TPageRef } from '@/types'
import {
  cloneElement,
  createContext,
  createRef,
  ReactNode,
  RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import BackgroundAudio from './components/BackgroundAudio'
import BottomNavigationBar from './components/BottomNavigationBar'
import DeckColumns from './components/Deck'
import DeckControls from './components/Deck/DeckControls'
import DraftBox from './components/DraftBox'
import DraftEditorHost from './components/DraftBox/DraftEditorHost'
import FullscreenNote from './components/FullscreenNote'
import NewPost from './components/NewPost'
import TooManyRelaysAlertDialog from './components/TooManyRelaysAlertDialog'
import { isElectron, isNative } from './lib/platform'
import { normalizeUrl } from './lib/url'
import { useDeck } from './providers/DeckProvider'
import { ColumnLayoutProvider, NARROW_COLUMN_WIDTH } from './providers/ColumnLayoutProvider'
import { NotificationProvider } from './providers/NotificationProvider'
import { useScreenSize } from './providers/ScreenSizeProvider'
import { useTheme } from './providers/ThemeProvider'
import { useUserPreferences } from './providers/UserPreferencesProvider'
import { PRIMARY_PAGE_MAP, PRIMARY_PAGE_REF_MAP, TPrimaryPageName } from './routes/primary'
import { SECONDARY_ROUTES } from './routes/secondary'
import modalManager from './services/modal-manager.service'

type TPrimaryPageContext = {
  navigate: (page: TPrimaryPageName, props?: object) => void
  current: TPrimaryPageName | null
  display: boolean
}

type TSecondaryPageContext = {
  push: (url: string) => void
  pop: () => void
  currentIndex: number
}

type TColumnStackContext = {
  isEmpty: boolean
}

type TSecondaryPageLocation = {
  pathname: string
  search: string
  hash: string
}

type TStackItem = {
  index: number
  url: string
  element: React.ReactElement | null
  ref: RefObject<TPageRef | null> | null
  hideBottomBar: boolean
}

const PrimaryPageContext = createContext<TPrimaryPageContext | undefined>(undefined)

const SecondaryPageContext = createContext<TSecondaryPageContext | undefined>(undefined)

const ColumnStackContext = createContext<TColumnStackContext | undefined>(undefined)

const SecondaryPageLocationContext = createContext<TSecondaryPageLocation | undefined>(undefined)

export function usePrimaryPage() {
  const context = useContext(PrimaryPageContext)
  if (!context) {
    throw new Error('usePrimaryPage must be used within a PrimaryPageContext.Provider')
  }
  return context
}

export function useSecondaryPage() {
  const context = useContext(SecondaryPageContext)
  if (!context) {
    throw new Error('usePrimaryPage must be used within a SecondaryPageContext.Provider')
  }
  return context
}

export function useColumnStack() {
  const context = useContext(ColumnStackContext)
  if (!context) {
    throw new Error('useColumnStack must be used within a ColumnStackHost')
  }
  return context
}

/**
 * Location of the secondary-page stack item the caller is rendered in. Column stacks
 * never touch window.history, so pages must read their query string/hash from here
 * instead of window.location. Falls back to window.location outside any stack item.
 */
export function useSecondaryPageLocation(): TSecondaryPageLocation {
  const context = useContext(SecondaryPageLocationContext)
  return context ?? window.location
}

function SecondaryPageLocationProvider({ url, children }: { url: string; children: ReactNode }) {
  const value = useMemo(() => {
    const parsed = new URL(url, window.location.origin)
    return { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash }
  }, [url])
  return (
    <SecondaryPageLocationContext.Provider value={value}>
      {children}
    </SecondaryPageLocationContext.Provider>
  )
}

export function PageManager({ maxStackSize = 5 }: { maxStackSize?: number }) {
  const [currentPrimaryPage, setCurrentPrimaryPage] = useState<TPrimaryPageName>('home')
  const [primaryPages, setPrimaryPages] = useState<
    { name: TPrimaryPageName; element: ReactNode; props?: any }[]
  >([
    {
      name: 'home',
      element: PRIMARY_PAGE_MAP.home
    }
  ])
  const [secondaryStack, setSecondaryStack] = useState<TStackItem[]>([])
  const bottomBarHidden =
    secondaryStack.length > 0 && secondaryStack[secondaryStack.length - 1].hideBottomBar
  const bottomBarOffset = bottomBarHidden ? '0px' : 'calc(env(safe-area-inset-bottom) + 3rem)'
  const { isSmallScreen, isLargeScreen } = useScreenSize()
  const { themeSetting } = useTheme()
  const { enableSingleColumnLayout, enableDeckLayout, sidebarCollapse } = useUserPreferences()
  const { addColumn } = useDeck()
  const stripRef = useRef<HTMLDivElement>(null)
  const { width: mainColumnWidth, setNode: setMainColumnNode } = useElementWidth()
  const ignorePopStateRef = useRef(false)
  const stateRef = useRef({
    currentPrimaryPage,
    secondaryStack,
    enableSingleColumnLayout,
    enableDeckLayout
  })
  stateRef.current = {
    currentPrimaryPage,
    secondaryStack,
    enableSingleColumnLayout,
    enableDeckLayout
  }

  useEffect(() => {
    if (isSmallScreen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        navigatePrimaryPage('search')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isSmallScreen])

  useEffect(() => {
    if (['/npub1', '/nprofile1'].some((prefix) => window.location.pathname.startsWith(prefix))) {
      window.history.replaceState(
        null,
        '',
        '/users' + window.location.pathname + window.location.search + window.location.hash
      )
    } else if (
      ['/note1', '/nevent1', '/naddr1'].some((prefix) =>
        window.location.pathname.startsWith(prefix)
      )
    ) {
      window.history.replaceState(
        null,
        '',
        '/notes' + window.location.pathname + window.location.search + window.location.hash
      )
    }
    window.history.pushState(null, '', window.location.href)
    if (window.location.pathname !== '/') {
      const url = window.location.pathname + window.location.search + window.location.hash
      setSecondaryStack((prevStack) => {
        if (isCurrentPage(prevStack, url)) return prevStack

        const { newStack, newItem } = pushNewPageToStack(
          prevStack,
          url,
          maxStackSize,
          window.history.state?.index
        )
        if (newItem) {
          window.history.replaceState({ index: newItem.index, url }, '', url)
        }
        return newStack
      })
    } else {
      const searchParams = new URLSearchParams(window.location.search)
      const r = searchParams.get('r')
      if (r) {
        const url = normalizeUrl(r)
        if (url) {
          navigatePrimaryPage('relay', { url })
        }
      }
      const page = searchParams.get('page')
      if (page && page in PRIMARY_PAGE_MAP) {
        navigatePrimaryPage(page as TPrimaryPageName)
      }
    }

    const onPopState = (e: PopStateEvent) => {
      if (ignorePopStateRef.current) {
        ignorePopStateRef.current = false
        return
      }

      const closeModal = modalManager.pop()
      if (closeModal) {
        ignorePopStateRef.current = true
        window.history.forward()
        return
      }

      let state = e.state as { index: number; url: string } | null
      setSecondaryStack((pre) => {
        const currentItem = pre[pre.length - 1] as TStackItem | undefined
        const currentIndex = currentItem?.index
        if (!state) {
          if (window.location.pathname + window.location.search + window.location.hash !== '/') {
            // Just change the URL
            return pre
          } else {
            // Back to root
            state = { index: -1, url: '/' }
          }
        }

        // Go forward
        if (currentIndex === undefined || state.index > currentIndex) {
          // Keep the entry's own index: after the stack was cleared, entries further
          // back in history still carry lower ones.
          const { newStack } = pushNewPageToStack(pre, state.url, maxStackSize, state.index)
          return newStack
        }

        if (state.index === currentIndex) {
          return pre
        }

        // Go back
        const newStack = pre.filter((item) => item.index <= state!.index)
        const topItem = newStack[newStack.length - 1] as TStackItem | undefined
        if (!topItem) {
          // Create a new stack item if it's not exist (e.g. when the user refreshes the page, the stack will be empty)
          const { element, ref, hideBottomBar } = findAndCloneElement(state.url, state.index)
          if (element) {
            newStack.push({
              index: state.index,
              url: state.url,
              element,
              ref,
              hideBottomBar: hideBottomBar ?? false
            })
          }
        } else if (!topItem.element) {
          // Load the element if it's not cached
          const { element, ref, hideBottomBar } = findAndCloneElement(topItem.url, state.index)
          if (element) {
            topItem.element = element
            topItem.ref = ref
            topItem.hideBottomBar = hideBottomBar ?? false
          }
        }
        if (newStack.length === 0) {
          window.history.replaceState(null, '', '/')
        }
        return newStack
      })
    }

    window.addEventListener('popstate', onPopState)

    return () => {
      window.removeEventListener('popstate', onPopState)
    }
  }, [])

  const popSecondaryPage = useCallback((delta = -1) => {
    const { secondaryStack } = stateRef.current
    if (secondaryStack.length <= -delta) {
      // back to home page
      window.history.replaceState(null, '', '/')
      setSecondaryStack([])
    } else {
      window.history.go(delta)
    }
  }, [])

  const clearSecondaryPages = useCallback(() => {
    const { secondaryStack } = stateRef.current
    if (secondaryStack.length === 0) return
    popSecondaryPage(-secondaryStack.length)
  }, [popSecondaryPage])

  // Global navigation renders into the main column, which leads the deck strip.
  // Offset 0 is its inline start in both writing directions.
  const revealMainColumn = useCallback(() => {
    if (!stateRef.current.enableDeckLayout) return
    stripRef.current?.scrollTo({ left: 0, behavior: getScrollBehavior('smooth') })
  }, [])

  const navigatePrimaryPage = useCallback(
    (page: TPrimaryPageName, props?: any) => {
      if (!PRIMARY_PAGE_MAP[page]) return
      const { currentPrimaryPage, enableSingleColumnLayout, enableDeckLayout } = stateRef.current
      const needScrollToTop = page === currentPrimaryPage
      setPrimaryPages((prev) => {
        const exists = prev.find((p) => p.name === page)
        if (exists && props) {
          exists.props = props
          return [...prev]
        } else if (!exists) {
          return [...prev, { name: page, element: PRIMARY_PAGE_MAP[page], props }]
        }
        return prev
      })
      setCurrentPrimaryPage(page)
      if (needScrollToTop) {
        PRIMARY_PAGE_REF_MAP[page].current?.scrollToTop('smooth')
      }
      if (enableSingleColumnLayout || enableDeckLayout) {
        clearSecondaryPages()
      }
      revealMainColumn()
    },
    [clearSecondaryPages, revealMainColumn]
  )

  const pushSecondaryPage = useCallback(
    (url: string, index?: number) => {
      revealMainColumn()
      setSecondaryStack((prevStack) => {
        if (isCurrentPage(prevStack, url)) {
          const currentItem = prevStack[prevStack.length - 1]
          if (currentItem?.ref?.current) {
            currentItem.ref.current.scrollToTop('instant')
          }
          return prevStack
        }

        const { newStack, newItem } = pushNewPageToStack(prevStack, url, maxStackSize, index)
        if (newItem) {
          window.history.pushState({ index: newItem.index, url }, '', url)
        }
        return newStack
      })
    },
    [maxStackSize, revealMainColumn]
  )

  const handleAddColumn = () => {
    addColumn()
    // Scroll the strip to its end once the new column has rendered.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const strip = stripRef.current
        if (!strip) return
        const maxScroll = strip.scrollWidth - strip.clientWidth
        const isRtl = getComputedStyle(strip).direction === 'rtl'
        strip.scrollTo({ left: isRtl ? -maxScroll : maxScroll, behavior: getScrollBehavior('smooth') })
      })
    })
  }

  const isWideSecondaryArticleEditor =
    !enableSingleColumnLayout &&
    !enableDeckLayout &&
    isLargeScreen &&
    /^\/articles\/(?:new|[^/]+\/edit)(?:[?#]|$)/.test(secondaryStack.at(-1)?.url ?? '')
  const primaryVisible =
    secondaryStack.length === 0 || (!enableSingleColumnLayout && !enableDeckLayout)
  const panelClassName = !enableSingleColumnLayout
    ? cn(
        'bg-background relative overflow-hidden',
        themeSetting === 'pure-black' ? 'border-s' : 'rounded-2xl'
      )
    : undefined

  const primaryPageContextValue = useMemo(
    () => ({
      navigate: navigatePrimaryPage,
      current: currentPrimaryPage,
      display: primaryVisible && !isWideSecondaryArticleEditor
    }),
    [navigatePrimaryPage, currentPrimaryPage, primaryVisible, isWideSecondaryArticleEditor]
  )

  const secondaryPageContextValue = useMemo(
    () => ({
      push: pushSecondaryPage,
      pop: popSecondaryPage,
      currentIndex: secondaryStack.length ? secondaryStack[secondaryStack.length - 1].index : 0
    }),
    [pushSecondaryPage, popSecondaryPage, secondaryStack]
  )

  // Keep providers, panels and page wrappers in the same tree positions in every mode.
  // Reparenting a cached React element still remounts it and loses its local state.

  useNativeNavigation(secondaryStack.length > 0, (path) => {
    const url = new URL(path, window.location.origin)
    if (url.pathname !== '/') {
      pushSecondaryPage(path)
      return
    }
    const relay = url.searchParams.get('r')
    if (relay && normalizeUrl(relay)) navigatePrimaryPage('relay', { url: normalizeUrl(relay) })
    else {
      const page = url.searchParams.get('page')
      navigatePrimaryPage(page && page in PRIMARY_PAGE_MAP ? (page as TPrimaryPageName) : 'home')
    }
  })

  return (
    <PrimaryPageContext.Provider value={primaryPageContextValue}>
      <SecondaryPageContext.Provider value={secondaryPageContextValue}>
        <CurrentRelaysProvider>
          <NotificationProvider>
            <div
              className={cn(
                !enableSingleColumnLayout && 'bg-surface-background flex flex-col items-center',
                isSmallScreen && 'safe-area-x'
              )}
              style={
                {
                  '--bottom-bar-offset': isSmallScreen ? bottomBarOffset : '0px'
                } as React.CSSProperties
              }
            >
              <div
                className={cn(
                  'w-full',
                  !enableSingleColumnLayout && 'bg-surface-background flex h-(--vh)',
                  !enableSingleColumnLayout && !enableDeckLayout && 'max-w-[1920px]',
                  enableSingleColumnLayout && !isSmallScreen && 'wide:justify-around flex'
                )}
              >
                <div
                  className={cn(
                    'shrink-0',
                    enableSingleColumnLayout &&
                      cn(
                        // Fixed widths use the viewport, so account for the scrollbar
                        // Radix removes (and the physical right margin it adds in RTL).
                        'wide:w-[calc((100%-var(--removed-body-scroll-bar-size,0px)-640px)/2)] pointer-events-none fixed start-0 top-0 z-10 flex h-(--vh) justify-end rtl:start-[var(--removed-body-scroll-bar-size,0px)]',
                        sidebarCollapse ? 'w-16' : 'w-52'
                      ),
                    isSmallScreen && 'hidden'
                  )}
                >
                  <div className="pointer-events-auto h-full">
                    <Sidebar />
                  </div>
                </div>
                <div
                  className={cn(
                    enableSingleColumnLayout && !isSmallScreen ? 'wide:w-full' : 'hidden',
                    sidebarCollapse ? 'w-16' : 'w-52'
                  )}
                />
                <div
                  ref={stripRef}
                  className={cn(
                    !enableSingleColumnLayout && 'flex min-w-0 flex-1',
                    enableDeckLayout && 'overflow-x-auto',
                    enableDeckLayout && themeSetting !== 'pure-black' && 'gap-2 py-2 pe-2',
                    enableSingleColumnLayout && 'contents'
                  )}
                >
                  <ColumnLayoutProvider
                    narrow={enableDeckLayout ? mainColumnWidth < NARROW_COLUMN_WIDTH : null}
                  >
                    <div
                      ref={setMainColumnNode}
                      className={cn(
                        !enableSingleColumnLayout &&
                          !enableDeckLayout &&
                          'grid w-full min-w-0 grid-cols-2',
                        !enableSingleColumnLayout &&
                          !enableDeckLayout &&
                          themeSetting !== 'pure-black' &&
                          'gap-2 py-2 pe-2',
                        enableDeckLayout && 'h-full max-w-[640px] min-w-[360px] flex-1 basis-0',
                        enableSingleColumnLayout &&
                          !isSmallScreen &&
                          'bg-background wide:w-[640px] wide:flex-auto wide:shrink-0 min-h-screen w-0 flex-1 border-x'
                      )}
                    >
                      <div
                        id="primary-page-panel"
                        className={cn(
                          panelClassName,
                          !enableSingleColumnLayout && themeSetting !== 'pure-black' && 'shadow-lg',
                          enableDeckLayout && 'h-full w-full'
                        )}
                        style={{ display: primaryVisible ? undefined : 'none' }}
                      >
                        {primaryPages.map(({ name, element, props }) => (
                          <div
                            key={name}
                            className={cn(!enableSingleColumnLayout && 'h-full w-full')}
                            style={{ display: currentPrimaryPage === name ? 'block' : 'none' }}
                          >
                            {props ? cloneElement(element as React.ReactElement, props) : element}
                          </div>
                        ))}
                      </div>
                      <div
                        id="secondary-page-panel"
                        className={cn(
                          panelClassName,
                          !enableSingleColumnLayout && secondaryStack.length === 0 && 'bg-surface',
                          !enableSingleColumnLayout &&
                            themeSetting !== 'pure-black' &&
                            secondaryStack.length > 0 &&
                            'shadow-lg',
                          enableDeckLayout && 'h-full w-full'
                        )}
                        style={{
                          display:
                            (enableSingleColumnLayout || enableDeckLayout) && !secondaryStack.length
                              ? 'none'
                              : undefined
                        }}
                      >
                        {secondaryStack.map((item, index) => (
                          <div
                            key={item.index}
                            className={cn(
                              'animate-page-enter',
                              !enableSingleColumnLayout && 'h-full w-full'
                            )}
                            style={{
                              display: index === secondaryStack.length - 1 ? 'block' : 'none'
                            }}
                          >
                            <SecondaryPageLocationProvider url={item.url}>
                              {item.element}
                            </SecondaryPageLocationProvider>
                          </div>
                        ))}
                      </div>
                    </div>
                  </ColumnLayoutProvider>
                  {enableDeckLayout && <DeckColumns />}
                </div>
                {enableDeckLayout && <DeckControls onAddColumn={handleAddColumn} />}
                <div
                  className={cn(
                    enableSingleColumnLayout && !isSmallScreen
                      ? 'wide:block wide:w-full hidden'
                      : 'hidden'
                  )}
                />
              </div>
              {isSmallScreen && !bottomBarHidden && <BottomNavigationBar />}
            </div>
            <TooManyRelaysAlertDialog />
            <BackgroundAudio
              className={cn(
                'fixed end-0 z-50 overflow-hidden',
                isSmallScreen
                  ? 'safe-area-x bg-background bottom-[calc(env(safe-area-inset-bottom)+3rem)] w-full max-w-none rounded-none border-x-0 border-y [--safe-area-padding:0.5rem]'
                  : 'bottom-20 w-80 rounded-s-full rounded-e-none border shadow-lg',
                isSmallScreen && bottomBarHidden && 'hidden'
              )}
            />
            <FullscreenNote />
            <DraftBox />
            <DraftEditorHost />
            <NewPost />
          </NotificationProvider>
        </CurrentRelaysProvider>
      </SecondaryPageContext.Provider>
    </PrimaryPageContext.Provider>
  )
}

/**
 * Gives one deck column its own in-memory secondary-page stack. Note clicks,
 * SecondaryPageLinks and back buttons inside the column act on this stack only;
 * it never touches window.history.
 *
 * With `initialUrl` the stack starts at that page, and going back from it calls `onExit`.
 */
export function ColumnStackHost({
  children,
  maxStackSize = 5,
  initialUrl,
  onExit
}: {
  children: ReactNode
  maxStackSize?: number
  initialUrl?: string
  onExit?: () => void
}) {
  const [stack, setStack] = useState<TStackItem[]>(() =>
    initialUrl ? pushNewPageToStack([], initialUrl, maxStackSize).newStack : []
  )
  const stackSizeRef = useRef(stack.length)
  stackSizeRef.current = stack.length

  const push = useCallback(
    (url: string) => {
      setStack((prevStack) => {
        if (isCurrentPage(prevStack, url)) {
          const currentItem = prevStack[prevStack.length - 1]
          currentItem?.ref?.current?.scrollToTop('instant')
          return prevStack
        }

        const { newStack } = pushNewPageToStack(prevStack, url, maxStackSize)
        return newStack
      })
    },
    [maxStackSize]
  )

  const pop = useCallback(() => {
    if (onExit && stackSizeRef.current <= 1) {
      onExit()
      return
    }
    setStack((prevStack) => {
      const newStack = prevStack.slice(0, -1)
      const topItem = newStack[newStack.length - 1]
      if (topItem && !topItem.element) {
        // The eldest cached elements are evicted beyond maxStackSize; rebuild the
        // page when it becomes the top again, like the global popstate handler.
        const { element, ref, hideBottomBar } = findAndCloneElement(topItem.url, topItem.index)
        if (element) {
          newStack[newStack.length - 1] = {
            ...topItem,
            element,
            ref,
            hideBottomBar: hideBottomBar ?? false
          }
        }
      }
      return newStack
    })
  }, [onExit])

  const currentIndex = stack.length ? stack[stack.length - 1].index : 0
  const secondaryPageContextValue = useMemo(
    () => ({ push, pop, currentIndex }),
    [push, pop, currentIndex]
  )
  const isEmpty = stack.length === 0
  const columnStackContextValue = useMemo(() => ({ isEmpty }), [isEmpty])

  return (
    <SecondaryPageContext.Provider value={secondaryPageContextValue}>
      <ColumnStackContext.Provider value={columnStackContextValue}>
        <div className="h-full w-full" style={{ display: isEmpty ? undefined : 'none' }}>
          {children}
        </div>
        {stack.map((item, index) => (
          <div
            key={item.index}
            className="animate-page-enter h-full w-full"
            style={{ display: index === stack.length - 1 ? 'block' : 'none' }}
          >
            <SecondaryPageLocationProvider url={item.url}>
              {item.element}
            </SecondaryPageLocationProvider>
          </div>
        ))}
      </ColumnStackContext.Provider>
    </SecondaryPageContext.Provider>
  )
}

export function SecondaryPageLink({
  to,
  children,
  className,
  onClick
}: {
  to: string
  children: React.ReactNode
  className?: string
  onClick?: (e: React.MouseEvent) => void
}) {
  const { push } = useSecondaryPage()

  const linkClassName = cn('cursor-pointer', className)
  const navigate = (event: React.MouseEvent) => {
    onClick?.(event)
    push(to)
  }

  if (isElectron() || isNative()) {
    return (
      <span role="button" className={linkClassName} onClick={navigate}>
        {children}
      </span>
    )
  }

  return (
    <a
      href={to}
      className={linkClassName}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node) ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return
        }
        event.preventDefault()
        navigate(event)
      }}
    >
      {children}
    </a>
  )
}

function isCurrentPage(stack: TStackItem[], url: string) {
  const currentPage = stack[stack.length - 1]
  if (!currentPage) return false

  return currentPage.url === url
}

function findAndCloneElement(url: string, index: number) {
  const path = url.split('?')[0].split('#')[0]
  for (const { matcher, element, hideBottomBar } of SECONDARY_ROUTES) {
    const params = matcher(path)
    if (!params) continue

    if (!element) return {}
    const ref = createRef<TPageRef>()
    return {
      element: cloneElement(element, { ...params, index, ref } as any),
      ref,
      hideBottomBar
    }
  }
  return {}
}

function pushNewPageToStack(
  stack: TStackItem[],
  url: string,
  maxStackSize = 5,
  specificIndex?: number
) {
  const currentItem = stack[stack.length - 1]
  const currentIndex = specificIndex ?? (currentItem ? currentItem.index + 1 : 0)

  const { element, ref, hideBottomBar } = findAndCloneElement(url, currentIndex)
  if (!element) return { newStack: stack, newItem: null }

  const newItem: TStackItem = {
    element,
    ref,
    url,
    index: currentIndex,
    hideBottomBar: hideBottomBar ?? false
  }
  const newStack = [...stack, newItem]
  const lastCachedIndex = newStack.findIndex((stack) => stack.element)
  // Clear the oldest cached element if there are too many cached elements
  if (newStack.length - lastCachedIndex > maxStackSize) {
    newStack[lastCachedIndex].element = null
  }
  return { newStack, newItem }
}
