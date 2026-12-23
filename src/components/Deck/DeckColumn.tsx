import FeedSwitcher from '@/components/FeedSwitcher'
import { TitlebarSlot } from '@/components/Titlebar'
import { Button } from '@/components/ui/button'
import { useElementWidth } from '@/hooks/useElementWidth'
import DeckColumnLayout from '@/layouts/DeckColumnLayout'
import { cn } from '@/lib/utils'
import { ColumnStackHost, useColumnStack } from '@/PageManager'
import FeedContent from '@/pages/primary/NoteListPage/FeedContent'
import FeedButton from '@/pages/primary/NoteListPage/FeedButton'
import { ColumnLayoutProvider, NARROW_COLUMN_WIDTH } from '@/providers/ColumnLayoutProvider'
import { useCurrentRelays } from '@/providers/CurrentRelaysProvider'
import { useDeck } from '@/providers/DeckProvider'
import { FeedProvider, useFeed } from '@/providers/FeedProvider'
import { useTheme } from '@/providers/ThemeProvider'
import { TDeckColumn, TFeedInfo, TPageRef } from '@/types'
import { DraggableAttributes, DraggableSyntheticListeners } from '@dnd-kit/core'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export default function DeckColumn({ column }: { column: TDeckColumn }) {
  const { themeSetting } = useTheme()
  const { updateColumnFeed } = useDeck()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id
  })
  const { width, setNode } = useElementWidth()

  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      setNodeRef(el)
      setNode(el)
    },
    [setNodeRef, setNode]
  )

  const scope = useMemo(
    () => ({
      feedInfo: column.feedInfo,
      onFeedInfoChange: (feedInfo: TFeedInfo) => updateColumnFeed(column.id, feedInfo)
    }),
    [column.feedInfo, column.id, updateColumnFeed]
  )

  const dragHandleProps = useMemo(() => ({ attributes, listeners }), [attributes, listeners])

  return (
    <div
      ref={setRefs}
      style={
        {
          transform: CSS.Transform.toString(transform),
          transition,
          opacity: isDragging ? 0.5 : 1,
          '--column-hue': column.hue
        } as React.CSSProperties
      }
      className={cn(
        'h-full max-w-[640px] min-w-[360px] flex-1 basis-0',
        'column-hue bg-background relative overflow-hidden',
        themeSetting === 'pure-black' ? 'border-s' : 'rounded-2xl'
      )}
    >
      <FeedProvider scope={scope}>
        <ColumnLayoutProvider narrow={width < NARROW_COLUMN_WIDTH}>
          <ColumnStackHost>
            <DeckColumnContent column={column} dragHandleProps={dragHandleProps} />
          </ColumnStackHost>
        </ColumnLayoutProvider>
      </FeedProvider>
    </div>
  )
}

function DeckColumnContent({
  column,
  dragHandleProps
}: {
  column: TDeckColumn
  // dnd-kit's draggable attributes + listeners, spread onto the grip handle so only
  // the handle starts a drag.
  dragHandleProps: {
    attributes: DraggableAttributes
    listeners: DraggableSyntheticListeners
  }
}) {
  const { t } = useTranslation()
  const { removeColumn } = useDeck()
  const { isEmpty } = useColumnStack()
  const { feedInfo, relayUrls, isReady } = useFeed()
  const { addRelayUrls, removeRelayUrls } = useCurrentRelays()
  const layoutRef = useRef<TPageRef>(null)

  useEffect(() => {
    layoutRef.current?.scrollToTop('instant')
  }, [JSON.stringify(relayUrls), feedInfo])

  useLayoutEffect(() => {
    if (relayUrls.length) {
      addRelayUrls(relayUrls)
      return () => {
        removeRelayUrls(relayUrls)
      }
    }
  }, [relayUrls])

  let content: React.ReactNode
  if (!isReady) {
    content = (
      <div className="text-muted-foreground pt-3 text-center text-sm">{t('loading...')}</div>
    )
  } else if (!feedInfo) {
    content = (
      <div className="px-4 py-3">
        <div className="pb-2 font-semibold">{t('Add column')}</div>
        <FeedSwitcher />
      </div>
    )
  } else {
    content = <FeedContent />
  }

  return (
    <DeckColumnLayout
      ref={layoutRef}
      active={isEmpty}
      titlebar={
        <div className="flex h-full items-center">
          <div
            className="hover:bg-foreground/10 shrink-0 cursor-grab touch-none rounded p-1.5 active:cursor-grabbing"
            {...dragHandleProps.attributes}
            {...dragHandleProps.listeners}
          >
            <GripVertical className="text-muted-foreground size-4" />
          </div>
          <FeedButton className="min-w-0 px-1.5" />
          <TitlebarSlot />
          <Button
            variant="ghost"
            size="titlebar-icon"
            className="w-8"
            title={t('Remove column')}
            onClick={() => removeColumn(column.id)}
          >
            <X />
          </Button>
        </div>
      }
    >
      {content}
    </DeckColumnLayout>
  )
}
