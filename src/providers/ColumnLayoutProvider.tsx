import { createContext, ReactNode, useContext } from 'react'
import { useScreenSize } from './ScreenSizeProvider'

/** Deck columns narrower than this use the compact arrangement. */
export const NARROW_COLUMN_WIDTH = 520

const ColumnLayoutContext = createContext<boolean | null>(null)

/**
 * Whether content should use its compact (phone-width) arrangement. Inside a deck column this
 * follows the column's width; elsewhere it follows the window (`isSmallScreen`).
 * Layout density only: interaction choices (drawer vs. popover) keep using `useScreenSize`.
 */
export function useNarrowLayout() {
  const narrow = useContext(ColumnLayoutContext)
  const { isSmallScreen } = useScreenSize()
  return narrow ?? isSmallScreen
}

export function ColumnLayoutProvider({
  narrow,
  children
}: {
  /** `null` follows the window, for content that is not in a deck column. */
  narrow: boolean | null
  children: ReactNode
}) {
  return <ColumnLayoutContext.Provider value={narrow}>{children}</ColumnLayoutContext.Provider>
}
