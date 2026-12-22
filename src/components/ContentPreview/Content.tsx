import {
  EmbeddedEmojiParser,
  EmbeddedEventParser,
  EmbeddedLegacyEventParser,
  EmbeddedLegacyMentionParser,
  EmbeddedMentionParser,
  EmbeddedUrlParser,
  parseContent
} from '@/lib/content-parser'
import { getImetaInfosFromEvent } from '@/lib/event'
import { getMediaKind } from '@/lib/media-kind'
import { cn } from '@/lib/utils'
import { TEmoji } from '@/types'
import { Event } from 'nostr-tools'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EmbeddedMentionText } from '../Embedded'
import Emoji from '../Emoji'
import MediaThumbnails, { useCanPreviewMedia } from './MediaThumbnails'

export default function Content({
  content,
  className,
  emojiInfos,
  event
}: {
  content: string
  className?: string
  emojiInfos?: TEmoji[]
  /** The note this content belongs to. Without it, media stays a text label. */
  event?: Event
}) {
  const { t } = useTranslation()
  const canPreviewMedia = useCanPreviewMedia(event)
  const imetaInfos = useMemo(
    () => (event && canPreviewMedia ? getImetaInfosFromEvent(event) : []),
    [event, canPreviewMedia]
  )
  const getMediaInfo = (url: string) =>
    imetaInfos.find((info) => info.url === url) ?? { url, pubkey: event?.pubkey }
  const nodes = useMemo(() => {
    return parseContent(content, [
      EmbeddedEventParser,
      EmbeddedMentionParser,
      EmbeddedUrlParser,
      EmbeddedLegacyEventParser,
      EmbeddedLegacyMentionParser,
      EmbeddedEmojiParser
    ])
  }, [content])

  return (
    <span dir="auto" className={cn('pointer-events-none', className)}>
      {nodes.map((node, index) => {
        if (canPreviewMedia && (node.type === 'image' || node.type === 'images')) {
          const urls = Array.isArray(node.data) ? node.data : [node.data]
          return <MediaThumbnails key={index} items={urls.map(getMediaInfo)} kind="image" />
        }
        if (canPreviewMedia && node.type === 'media') {
          const info = getMediaInfo(node.data)
          if (getMediaKind(info.url, info.mimeType) !== 'audio') {
            return <MediaThumbnails key={index} items={[info]} kind="video" />
          }
        }
        if (node.type === 'image' || node.type === 'images') {
          return index > 0 ? ` [${t('Image')}]` : `[${t('Image')}]`
        }
        if (node.type === 'media') {
          return index > 0 ? ` [${t('Media')}]` : `[${t('Media')}]`
        }
        if (node.type === 'event') {
          return index > 0 ? ` [${t('Note')}]` : `[${t('Note')}]`
        }
        if (node.type === 'mention') {
          return <EmbeddedMentionText key={index} userId={node.data.split(':')[1]} />
        }
        if (node.type === 'emoji') {
          const shortcode = node.data.split(':')[1]
          const emoji = emojiInfos?.find((e) => e.shortcode === shortcode)
          if (!emoji) return node.data
          return <Emoji key={index} emoji={emoji} classNames={{ img: 'size-4' }} />
        }
        return node.data
      })}
    </span>
  )
}
