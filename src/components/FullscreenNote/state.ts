import { atom } from 'jotai'
import { createContext } from 'react'

/** Path of the note shown in full screen. */
export const fullscreenNoteAtom = atom<string | null>(null)

/** Whether the caller is rendered inside the full-screen view. */
export const FullscreenContext = createContext(false)
