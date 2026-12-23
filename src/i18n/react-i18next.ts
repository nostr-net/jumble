import i18n, { type i18n as I18n, type TFunction, type ThirdPartyModule } from 'i18next'
import { useSyncExternalStore } from 'react'

// Stands in for the "react-i18next" package (see the alias in vite.shared.ts). The
// original hook clones the i18n instance and adds a listener for every component that
// uses it, dozens of times per note. This app has one instance and one namespace, so
// all components can share a single snapshot.

type TTranslation = { t: TFunction; i18n: I18n; ready: boolean }

const listeners = new Set<() => void>()
let snapshot: TTranslation | undefined

function getSnapshot(): TTranslation {
  snapshot ??= {
    t: i18n.getFixedT(i18n.language ?? null),
    i18n,
    ready: i18n.isInitialized
  }
  return snapshot
}

function refresh() {
  snapshot = undefined
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const initReactI18next: ThirdPartyModule = {
  type: '3rdParty',
  init: () => {
    i18n.on('initialized', refresh)
    i18n.on('languageChanged', refresh)
  }
}

export function useTranslation() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
