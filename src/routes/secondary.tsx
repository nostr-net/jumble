import { supportsDirectMessages } from '@/lib/platform-capabilities'
import BookmarkPage from '@/pages/secondary/BookmarkPage'
import DmConversationPage from '@/pages/secondary/DmConversationPage'
import ExternalContentPage from '@/pages/secondary/ExternalContentPage'
import FollowingListPage from '@/pages/secondary/FollowingListPage'
import FollowPackPage from '@/pages/secondary/FollowPackPage'
import MuteListPage from '@/pages/secondary/MuteListPage'
import NoteListPage from '@/pages/secondary/NoteListPage'
import NotePage from '@/pages/secondary/NotePage'
import ProfileListPage from '@/pages/secondary/ProfileListPage'
import ProfilePage from '@/pages/secondary/ProfilePage'
import RelayPage from '@/pages/secondary/RelayPage'
import RelayActivityPage from '@/pages/secondary/RelayActivityPage'
import SearchPage from '@/pages/secondary/SearchPage'
import UserAggregationDetailPage from '@/pages/secondary/UserAggregationDetailPage'
import { createRouteMatcher } from '@/lib/route-match'
import { isValidElement } from 'react'
import { lazyPage } from './lazy-page'

const AccountSettingsPage = lazyPage(() => import('@/pages/secondary/AccountSettingsPage'))
const ArticleEditorPage = lazyPage(() => import('@/pages/secondary/ArticleEditorPage'))
const AppearanceSettingsPage = lazyPage(() => import('@/pages/secondary/AppearanceSettingsPage'))
const EmojiPackSettingsPage = lazyPage(() => import('@/pages/secondary/EmojiPackSettingsPage'))
const EmojiSetEditorPage = lazyPage(() => import('@/pages/secondary/EmojiSetEditorPage'))
const GeneralSettingsPage = lazyPage(() => import('@/pages/secondary/GeneralSettingsPage'))
const NotificationSettingsPage = lazyPage(
  () => import('@/pages/secondary/NotificationSettingsPage')
)
const OthersRelaySettingsPage = lazyPage(() => import('@/pages/secondary/OthersRelaySettingsPage'))
const PostSettingsPage = lazyPage(() => import('@/pages/secondary/PostSettingsPage'))
const ProfileEditorPage = lazyPage(() => import('@/pages/secondary/ProfileEditorPage'))
const RelayReviewsPage = lazyPage(() => import('@/pages/secondary/RelayReviewsPage'))
const RelaySettingsPage = lazyPage(() => import('@/pages/secondary/RelaySettingsPage'))
const RizfulPage = lazyPage(() => import('@/pages/secondary/RizfulPage'))
const SettingsPage = lazyPage(() => import('@/pages/secondary/SettingsPage'))
const SlashCommandsPage = lazyPage(() => import('@/pages/secondary/SlashCommandsPage'))
const StandaloneEmojiEditorPage = lazyPage(
  () => import('@/pages/secondary/StandaloneEmojiEditorPage')
)
const SystemSettingsPage = lazyPage(() => import('@/pages/secondary/SystemSettingsPage'))
const TranslationPage = lazyPage(() => import('@/pages/secondary/TranslationPage'))
const WalletPage = lazyPage(() => import('@/pages/secondary/WalletPage'))
// Right column routes
const SECONDARY_ROUTE_CONFIGS: {
  path: string
  element: React.ReactElement | null
  hideBottomBar?: boolean
}[] = [
  { path: '/notes', element: <NoteListPage /> },
  { path: '/notes/:id', element: <NotePage /> },
  { path: '/articles/new', element: <ArticleEditorPage />, hideBottomBar: true },
  { path: '/articles/:id/edit', element: <ArticleEditorPage />, hideBottomBar: true },
  { path: '/users', element: <ProfileListPage /> },
  { path: '/users/:id', element: <ProfilePage /> },
  { path: '/users/:id/following', element: <FollowingListPage /> },
  { path: '/users/:id/relays', element: <OthersRelaySettingsPage /> },
  { path: '/users/:id/commands', element: <SlashCommandsPage /> },
  { path: '/relays/:url', element: <RelayPage /> },
  { path: '/relays/:url/activity', element: <RelayActivityPage /> },
  { path: '/relays/:url/reviews', element: <RelayReviewsPage /> },
  { path: '/search', element: <SearchPage /> },
  { path: '/external-content', element: <ExternalContentPage /> },
  { path: '/settings', element: <SettingsPage /> },
  { path: '/settings/relays', element: <RelaySettingsPage /> },
  { path: '/settings/wallet', element: <WalletPage /> },
  { path: '/settings/posts', element: <PostSettingsPage /> },
  { path: '/settings/commands', element: <SlashCommandsPage /> },
  { path: '/settings/general', element: <GeneralSettingsPage /> },
  { path: '/settings/notifications', element: <NotificationSettingsPage /> },
  { path: '/settings/appearance', element: <AppearanceSettingsPage /> },
  { path: '/settings/translation', element: <TranslationPage /> },
  { path: '/settings/emoji-packs', element: <EmojiPackSettingsPage /> },
  { path: '/emoji-set-editor', element: <EmojiSetEditorPage /> },
  { path: '/emoji-set-editor/:id', element: <EmojiSetEditorPage /> },
  { path: '/standalone-emoji-editor', element: <StandaloneEmojiEditorPage /> },
  { path: '/settings/system', element: <SystemSettingsPage /> },
  { path: '/settings/account', element: <AccountSettingsPage /> },
  { path: '/profile-editor', element: <ProfileEditorPage /> },
  { path: '/mutes', element: <MuteListPage /> },
  { path: '/rizful', element: <RizfulPage /> },
  { path: '/bookmarks', element: <BookmarkPage /> },
  { path: '/follow-packs/:id', element: <FollowPackPage /> },
  { path: '/user-aggregation/:feedId/:npub', element: <UserAggregationDetailPage /> },
  { path: '/dms/:pubkey', element: <DmConversationPage />, hideBottomBar: true }
]

export const SECONDARY_ROUTES = SECONDARY_ROUTE_CONFIGS.filter(
  ({ path }) => path !== '/dms/:pubkey' || supportsDirectMessages()
).map(({ path, element, hideBottomBar }) => ({
  path,
  element: isValidElement(element) ? element : null,
  matcher: createRouteMatcher(path),
  hideBottomBar: hideBottomBar ?? false
}))
