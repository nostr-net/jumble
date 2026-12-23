import Tabs from '@/components/Tabs'
import { RefreshButton } from '@/components/RefreshButton'
import { useTitlebarSlot } from '@/components/Titlebar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useNarrowLayout } from '@/providers/ColumnLayoutProvider'
import { ChevronDown, RefreshCcw, SlidersHorizontal } from 'lucide-react'
import { ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

type TFeedTabsProps = Omit<ComponentProps<typeof Tabs>, 'onTabChange' | 'onCustomize'> & {
  onTabChange: (tab: string) => void
  onCustomize: () => void
  /** Left out for touch screens, which pull to refresh. */
  onRefresh?: () => void
}

/**
 * Tabs of a feed. They become a menu in the titlebar on pages that have room for one
 * there (see `TitlebarSlot`), and a bar of their own everywhere else.
 */
export default function FeedTabs({ onRefresh, options, ...props }: TFeedTabsProps) {
  const slot = useTitlebarSlot()

  if (slot) {
    return createPortal(<TabsMenu onRefresh={onRefresh} options={options} {...props} />, slot)
  }

  return (
    <Tabs
      {...props}
      options={
        <>
          {onRefresh && <RefreshButton onClick={onRefresh} />}
          {options}
        </>
      }
    />
  )
}

function TabsMenu({ tabs, value, onTabChange, onCustomize, onRefresh, options }: TFeedTabsProps) {
  const { t } = useTranslation()
  const narrow = useNarrowLayout()
  const activeTab = tabs.find((tab) => tab.value === value)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className={cn(
              'text-muted-foreground hover:text-foreground gap-1 [&_svg]:size-3.5',
              narrow ? 'px-1.5' : 'px-2'
            )}
          >
            <span className="max-w-32 truncate">{activeTab && t(activeTab.label)}</span>
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup value={value} onValueChange={onTabChange}>
            {tabs.map((tab) => (
              <DropdownMenuRadioItem key={tab.value} value={tab.value}>
                {t(tab.label)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          {onRefresh && (
            <DropdownMenuItem onClick={onRefresh}>
              <RefreshCcw />
              {t('Refresh')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onCustomize}>
            <SlidersHorizontal />
            {t('Customize tabs')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className={cn('ms-auto flex items-center', narrow && '[&>button]:w-8')}>{options}</div>
    </>
  )
}
