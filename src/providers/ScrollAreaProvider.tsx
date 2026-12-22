import { createContext, ReactNode, RefObject, useContext, useMemo } from 'react'

type TScrollAreaContext = {
  /** Scroll container of the enclosing page or column; undefined when the window scrolls. */
  scrollAreaRef?: RefObject<HTMLDivElement | null>
}

const ScrollAreaContext = createContext<TScrollAreaContext>({})

export const useScrollArea = () => useContext(ScrollAreaContext)

export function ScrollAreaProvider({
  scrollAreaRef,
  children
}: {
  scrollAreaRef?: RefObject<HTMLDivElement | null>
  children: ReactNode
}) {
  const value = useMemo(() => ({ scrollAreaRef }), [scrollAreaRef])
  return <ScrollAreaContext.Provider value={value}>{children}</ScrollAreaContext.Provider>
}
