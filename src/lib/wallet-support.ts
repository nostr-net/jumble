import type { onConnected, onDisconnected } from '@getalby/bitcoin-connect'

type TWalletSupport = {
  onConnected: typeof onConnected
  onDisconnected: typeof onDisconnected
}

let support: TWalletSupport | undefined
const listeners = new Set<(support: TWalletSupport) => void>()

/**
 * Runs once the wallet library is there, whoever loaded it: the background preload can
 * fail, and a page or payment that needs it may load it later.
 */
export function whenWalletSupported(listener: (support: TWalletSupport) => void) {
  if (support) listener(support)
  else listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function announceWalletSupport(loaded: TWalletSupport) {
  support = loaded
  for (const listener of listeners) listener(loaded)
  listeners.clear()
}
