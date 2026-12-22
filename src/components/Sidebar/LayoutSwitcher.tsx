import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useUserPreferences } from '@/providers/UserPreferencesProvider'
import { TLayoutMode } from '@/types'
import { Columns2, Columns3, PanelLeft } from 'lucide-react'

export default function LayoutSwitcher({
  collapse,
  disabled = false
}: {
  collapse: boolean
  disabled?: boolean
}) {
  const { layoutMode, updateLayoutMode } = useUserPreferences()

  if (collapse) {
    const nextMode: TLayoutMode =
      layoutMode === 'double' ? 'single' : layoutMode === 'single' ? 'deck' : 'double'
    const Icon = layoutMode === 'double' ? Columns2 : layoutMode === 'single' ? PanelLeft : Columns3
    return (
      <Button
        variant="ghost"
        className="size-12 hover:border"
        disabled={disabled}
        onClick={() => updateLayoutMode(nextMode)}
      >
        <Icon className="size-5!" />
      </Button>
    )
  }

  return (
    <div
      className={cn(
        'rounded-lg bg-muted p-1 shadow-inner',
        disabled && 'pointer-events-none opacity-50'
      )}
    >
      <div className="relative flex items-center justify-around">
        <div
          className="z-10 flex w-full cursor-pointer flex-col items-center py-1"
          onClick={() => updateLayoutMode('double')}
        >
          <Columns2
            className={cn('size-5', layoutMode !== 'double' && 'text-muted-foreground')}
          />
        </div>
        <div
          className="z-10 flex w-full cursor-pointer flex-col items-center py-1"
          onClick={() => updateLayoutMode('single')}
        >
          <PanelLeft
            className={cn('size-5', layoutMode !== 'single' && 'text-muted-foreground')}
          />
        </div>
        <div
          className="z-10 flex w-full cursor-pointer flex-col items-center py-1"
          onClick={() => updateLayoutMode('deck')}
        >
          <Columns3
            className={cn('size-5', layoutMode !== 'deck' && 'text-muted-foreground')}
          />
        </div>
        <div
          className={cn(
            'absolute inset-0 start-0 top-0 h-full w-1/3 rounded-md shadow-xs transition-transform',
            layoutMode === 'double' && 'translate-x-0 bg-surface-background',
            layoutMode === 'single' && 'translate-x-full rtl:-translate-x-full bg-background',
            layoutMode === 'deck' && 'translate-x-[200%] rtl:-translate-x-[200%] bg-background'
          )}
        />
      </div>
    </div>
  )
}
