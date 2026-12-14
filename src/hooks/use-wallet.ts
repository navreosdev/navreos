'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { initWallets, WALLET_SERVER_STATE, walletStore } from '@/lib/solana/wallet'

export function useWallet() {
  const state = useSyncExternalStore(walletStore.subscribe, walletStore.get, () => WALLET_SERVER_STATE)
  useEffect(() => {
    initWallets()
  }, [])
  return state
}
