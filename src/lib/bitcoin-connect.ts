import { isAndroid } from '@/lib/platform'
import { announceWalletSupport } from '@/lib/wallet-support'
import { init, onConnected, onDisconnected } from '@getalby/bitcoin-connect'

// Large, and only needed for payments: load this module with a dynamic import, or
// statically from a page that is itself loaded on demand. Initialising here means
// nothing can use the library before it is configured.
init({
  appName: 'Jumble',
  showBalance: false,
  ...(isAndroid() ? { filters: ['nwc'] } : {})
})
announceWalletSupport({ onConnected, onDisconnected })

export { connectNWC, WebLNProviders } from '@getalby/bitcoin-connect'
export { closeModal, disconnect, launchModal, launchPaymentModal } from '@getalby/bitcoin-connect'
