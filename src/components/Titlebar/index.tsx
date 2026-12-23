import { cn } from '@/lib/utils'
import { createContext, ReactNode, useContext, useMemo, useState } from 'react'

type TTitlebarSlot = {
  node: HTMLElement | null
  setNode: (node: HTMLElement | null) => void
}

const TitlebarSlotContext = createContext<TTitlebarSlot | null>(null)

/** Lets the feed on a page put its tabs into the page's titlebar. */
export function TitlebarSlotProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const value = useMemo(() => ({ node, setNode }), [node])
  return <TitlebarSlotContext.Provider value={value}>{children}</TitlebarSlotContext.Provider>
}

/** Marks where the tabs go. Without it, they get a bar of their own below the titlebar. */
export function TitlebarSlot() {
  const slot = useContext(TitlebarSlotContext)
  return <div ref={slot?.setNode} className="flex shrink-0 grow items-center" />
}

export function useTitlebarSlot() {
  return useContext(TitlebarSlotContext)?.node ?? null
}

export function Titlebar({
  children,
  className,
  hideBottomBorder = false
}: {
  children?: React.ReactNode
  className?: string
  hideBottomBorder?: boolean
}) {
  return (
    <div
      className={cn(
        'page-header sticky top-0 z-40 h-12 w-full select-none [&_svg]:size-5 [&_svg]:shrink-0',
        !hideBottomBorder && 'border-foreground/5 border-b',
        className
      )}
    >
      {children}
    </div>
  )
}

export function ThreeSectionTitlebar({
  left,
  center,
  right,
  sideWidth = '3rem',
  className,
  hideBottomBorder
}: {
  left?: React.ReactNode
  center?: React.ReactNode
  right?: React.ReactNode
  sideWidth?: string
  className?: string
  hideBottomBorder?: boolean
}) {
  // Keep both sides equal even when an action's label exceeds the reserved width.
  const sideStyle = { flex: `0 0 ${sideWidth}`, minWidth: 0 }

  return (
    <Titlebar className={cn('p-1', className)} hideBottomBorder={hideBottomBorder}>
      <div className="flex h-full items-center">
        <div className="flex items-center justify-start" style={sideStyle}>
          {left}
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center px-1">
          {typeof center === 'string' ? (
            <div className="truncate text-lg font-semibold">{center}</div>
          ) : (
            center
          )}
        </div>
        <div className="flex items-center justify-end" style={sideStyle}>
          {right}
        </div>
      </div>
    </Titlebar>
  )
}
