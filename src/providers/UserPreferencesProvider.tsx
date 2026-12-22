import client from '@/services/client.service'
import storage from '@/services/local-storage.service'
import {
  TEmoji,
  TFeedTabConfig,
  TLayoutMode,
  TNotificationStyle,
  TNotificationTabConfig
} from '@/types'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useScreenSize } from './ScreenSizeProvider'

type TUserPreferencesContext = {
  notificationListStyle: TNotificationStyle
  updateNotificationListStyle: (style: TNotificationStyle) => void

  muteMedia: boolean
  updateMuteMedia: (mute: boolean) => void

  showLinkPreviews: boolean
  updateShowLinkPreviews: (show: boolean) => void

  sidebarCollapse: boolean
  updateSidebarCollapse: (collapse: boolean) => void

  layoutMode: TLayoutMode
  enableDeckLayout: boolean
  enableSingleColumnLayout: boolean
  updateLayoutMode: (mode: TLayoutMode) => void

  showFeedTopics: boolean
  updateShowFeedTopics: (show: boolean) => void

  showFeedPopularNotes: boolean
  updateShowFeedPopularNotes: (show: boolean) => void

  enableDm: boolean
  updateEnableDm: (enable: boolean) => void

  useNip22Replies: boolean
  updateUseNip22Replies: (use: boolean) => void

  quickReaction: boolean
  updateQuickReaction: (enable: boolean) => void

  quickReactionEmoji: string | TEmoji
  updateQuickReactionEmoji: (emoji: string | TEmoji) => void

  allowInsecureConnection: boolean
  updateAllowInsecureConnection: (allow: boolean) => void

  feedTabs: TFeedTabConfig[]
  updateFeedTabs: (tabs: TFeedTabConfig[]) => void

  notificationTabs: TNotificationTabConfig[]
  updateNotificationTabs: (tabs: TNotificationTabConfig[]) => void
}

const UserPreferencesContext = createContext<TUserPreferencesContext | undefined>(undefined)

export const useUserPreferences = () => {
  const context = useContext(UserPreferencesContext)
  if (!context) {
    throw new Error('useUserPreferences must be used within a UserPreferencesProvider')
  }
  return context
}

export function UserPreferencesProvider({ children }: { children: React.ReactNode }) {
  const { isSmallScreen } = useScreenSize()
  const [notificationListStyle, setNotificationListStyle] = useState(
    storage.getNotificationListStyle()
  )
  const [muteMedia, setMuteMedia] = useState(true)
  const [showLinkPreviews, setShowLinkPreviews] = useState(storage.getShowLinkPreviews())
  const [sidebarCollapse, setSidebarCollapse] = useState(storage.getSidebarCollapse())
  const [singleColumnLayoutPref, setSingleColumnLayoutPref] = useState(
    storage.getEnableSingleColumnLayout()
  )
  const [deckLayoutPref, setDeckLayoutPref] = useState(storage.getEnableDeckLayout())
  const [enableDm, setEnableDm] = useState(storage.getEnableDm())
  const [showFeedTopics, setShowFeedTopics] = useState(storage.getShowFeedTopics())
  const [showFeedPopularNotes, setShowFeedPopularNotes] = useState(
    storage.getShowFeedPopularNotes()
  )
  const [useNip22Replies, setUseNip22Replies] = useState(storage.getUseNip22Replies())
  const [quickReaction, setQuickReaction] = useState(storage.getQuickReaction())
  const [quickReactionEmoji, setQuickReactionEmoji] = useState(storage.getQuickReactionEmoji())

  const [allowInsecureConnection, setAllowInsecureConnection] = useState(
    storage.getAllowInsecureConnection()
  )
  const [feedTabs, setFeedTabs] = useState<TFeedTabConfig[]>(storage.getFeedTabs())
  const [notificationTabs, setNotificationTabs] = useState<TNotificationTabConfig[]>(
    storage.getNotificationTabs()
  )

  const layoutMode: TLayoutMode = isSmallScreen
    ? 'single'
    : deckLayoutPref
      ? 'deck'
      : singleColumnLayoutPref
        ? 'single'
        : 'double'
  const enableDeckLayout = layoutMode === 'deck'
  const enableSingleColumnLayout = layoutMode === 'single'

  useEffect(() => {
    if (!isSmallScreen && enableSingleColumnLayout) {
      document.documentElement.style.setProperty('overflow-y', 'scroll')
    } else {
      document.documentElement.style.removeProperty('overflow-y')
    }
  }, [enableSingleColumnLayout, isSmallScreen])

  const updateNotificationListStyle = useCallback((style: TNotificationStyle) => {
    setNotificationListStyle(style)
    storage.setNotificationListStyle(style)
  }, [])

  const updateSidebarCollapse = useCallback((collapse: boolean) => {
    setSidebarCollapse(collapse)
    storage.setSidebarCollapse(collapse)
  }, [])

  const updateShowLinkPreviews = useCallback((show: boolean) => {
    setShowLinkPreviews(show)
    storage.setShowLinkPreviews(show)
  }, [])

  const updateLayoutMode = useCallback((mode: TLayoutMode) => {
    if (mode === 'deck') {
      setDeckLayoutPref(true)
      storage.setEnableDeckLayout(true)
    } else {
      setDeckLayoutPref(false)
      storage.setEnableDeckLayout(false)
      const single = mode === 'single'
      setSingleColumnLayoutPref(single)
      storage.setEnableSingleColumnLayout(single)
    }
  }, [])

  const updateEnableDm = useCallback((enable: boolean) => {
    storage.setEnableDm(enable)
    setEnableDm(storage.getEnableDm())
  }, [])

  const updateShowFeedTopics = useCallback((show: boolean) => {
    setShowFeedTopics(show)
    storage.setShowFeedTopics(show)
  }, [])

  const updateShowFeedPopularNotes = useCallback((show: boolean) => {
    setShowFeedPopularNotes(show)
    storage.setShowFeedPopularNotes(show)
  }, [])

  const updateUseNip22Replies = useCallback((use: boolean) => {
    setUseNip22Replies(use)
    storage.setUseNip22Replies(use)
  }, [])

  const updateQuickReaction = useCallback((enable: boolean) => {
    setQuickReaction(enable)
    storage.setQuickReaction(enable)
  }, [])

  const updateQuickReactionEmoji = useCallback((emoji: string | TEmoji) => {
    setQuickReactionEmoji(emoji)
    storage.setQuickReactionEmoji(emoji)
  }, [])

  const updateAllowInsecureConnection = useCallback((allow: boolean) => {
    setAllowInsecureConnection(allow)
    storage.setAllowInsecureConnection(allow)
    client.setAllowInsecure(allow)
  }, [])

  const updateFeedTabs = useCallback((tabs: TFeedTabConfig[]) => {
    setFeedTabs(tabs)
    storage.setFeedTabs(tabs)
  }, [])

  const updateNotificationTabs = useCallback((tabs: TNotificationTabConfig[]) => {
    setNotificationTabs(tabs)
    storage.setNotificationTabs(tabs)
  }, [])

  const value = useMemo(
    () => ({
      notificationListStyle,
      updateNotificationListStyle,
      muteMedia,
      updateMuteMedia: setMuteMedia,
      showLinkPreviews,
      updateShowLinkPreviews,
      sidebarCollapse,
      updateSidebarCollapse,
      layoutMode,
      enableDeckLayout,
      enableSingleColumnLayout,
      updateLayoutMode,
      showFeedTopics,
      updateShowFeedTopics,
      showFeedPopularNotes,
      updateShowFeedPopularNotes,
      enableDm,
      updateEnableDm,
      useNip22Replies,
      updateUseNip22Replies,
      quickReaction,
      updateQuickReaction,
      quickReactionEmoji,
      updateQuickReactionEmoji,
      allowInsecureConnection,
      updateAllowInsecureConnection,
      feedTabs,
      updateFeedTabs,
      notificationTabs,
      updateNotificationTabs
    }),
    [
      notificationListStyle,
      updateNotificationListStyle,
      muteMedia,
      showLinkPreviews,
      updateShowLinkPreviews,
      sidebarCollapse,
      updateSidebarCollapse,
      layoutMode,
      enableDeckLayout,
      enableSingleColumnLayout,
      updateLayoutMode,
      showFeedTopics,
      updateShowFeedTopics,
      showFeedPopularNotes,
      updateShowFeedPopularNotes,
      enableDm,
      updateEnableDm,
      useNip22Replies,
      updateUseNip22Replies,
      quickReaction,
      updateQuickReaction,
      quickReactionEmoji,
      updateQuickReactionEmoji,
      allowInsecureConnection,
      updateAllowInsecureConnection,
      feedTabs,
      updateFeedTabs,
      notificationTabs,
      updateNotificationTabs
    ]
  )

  return <UserPreferencesContext.Provider value={value}>{children}</UserPreferencesContext.Provider>
}
