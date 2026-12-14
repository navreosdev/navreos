'use client'

import { getWallets } from '@wallet-standard/app'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import type { StandardConnectFeature, StandardDisconnectFeature, StandardEventsFeature } from '@wallet-standard/features'

import { SOLANA } from '@/config/site'
import { createStore } from '@/lib/store'
import { syslog } from '@/lib/syslog'

/**
 * Wallet connection through the Wallet Standard, the interface Solana wallets (Phantom, Solflare, Backpack
 * and the rest) register themselves with. No adapter list, no wallet-specific code: whatever the browser has
 * installed shows up. The paper engine never touches the wallet; the live execution adapter asks it to sign
 * a message (solana:signMessage) and nothing else, and every signature needs the wallet's own approval.
 */
export interface WalletOption {
  name: string
  icon: string
  mainnet: boolean
}

export interface WalletState {
  ready: boolean
  options: WalletOption[]
  status: 'disconnected' | 'connecting' | 'connected'
  walletName: string | null
  walletIcon: string | null
  address: string | null
  mainnet: boolean
  canSignMessage: boolean
  error: string | null
}

const INITIAL: WalletState = { ready: false, options: [], status: 'disconnected', walletName: null, walletIcon: null, address: null, mainnet: false, canSignMessage: false, error: null }
export const walletStore = createStore<WalletState>(INITIAL)
export const WALLET_SERVER_STATE = INITIAL

const REMEMBER = 'navreos:wallet'
let registry: ReturnType<typeof getWallets> | null = null
let active: { wallet: Wallet; account: WalletAccount; off: (() => void) | null } | null = null

const isSolana = (w: Wallet) => w.chains.some((c) => c.startsWith('solana:')) && 'standard:connect' in w.features
const pickAccount = (accounts: readonly WalletAccount[]) => accounts.find((a) => a.chains.includes(SOLANA.chain)) ?? accounts.find((a) => a.chains.some((c) => c.startsWith('solana:'))) ?? null
const safeIcon = (icon: string | undefined) => (icon && /^data:image\/(png|svg\+xml|webp|gif|jpeg);/.test(icon) ? icon : '')

function listOptions(): WalletOption[] {
  const seen = new Set<string>()
  return (registry?.get() ?? [])
    .filter(isSolana)
    .filter((w) => (seen.has(w.name) ? false : (seen.add(w.name), true)))
    .map((w) => ({ name: w.name, icon: safeIcon(w.icon), mainnet: w.chains.includes(SOLANA.chain) }))
}

function show(wallet: Wallet, account: WalletAccount | null) {
  if (!account) {
    active?.off?.()
    active = null
    walletStore.set((s) => ({ ...s, status: 'disconnected', walletName: null, walletIcon: null, address: null, mainnet: false, canSignMessage: false }))
    return
  }
  if (active) active.account = account
  walletStore.set((s) => ({ ...s, status: 'connected', walletName: wallet.name, walletIcon: safeIcon(wallet.icon), address: account.address, mainnet: account.chains.includes(SOLANA.chain), canSignMessage: 'solana:signMessage' in wallet.features, error: null }))
}

async function connectTo(wallet: Wallet, silent: boolean): Promise<void> {
  const feature = (wallet.features as Partial<StandardConnectFeature>)['standard:connect']
  if (!feature) throw new Error(`${wallet.name} does not support connecting.`)
  const { accounts } = await feature.connect(silent ? { silent: true } : undefined)
  const account = pickAccount(accounts.length > 0 ? accounts : wallet.accounts)
  if (!account) {
    if (silent) return
    throw new Error(`${wallet.name} did not share a Solana account.`)
  }
  active?.off?.()
  const events = (wallet.features as Partial<StandardEventsFeature>)['standard:events']
  const off = events ? events.on('change', ({ accounts: changed }) => (changed ? show(wallet, pickAccount(changed)) : undefined)) : null
  active = { wallet, account, off }
  show(wallet, account)
  syslog('wallet', `${wallet.name} linked · ${account.address.slice(0, 4)}…${account.address.slice(-4)}`)
  try {
    localStorage.setItem(REMEMBER, wallet.name)
  } catch {
    // storage refused: the wallet simply is not remembered
  }
}

/** Starts wallet discovery. Safe to call more than once. */
export function initWallets(): void {
  if (registry || typeof window === 'undefined') return
  registry = getWallets()
  const refresh = () => walletStore.set((s) => ({ ...s, ready: true, options: listOptions() }))
  registry.on('register', refresh)
  registry.on('unregister', refresh)
  refresh()
  let remembered: string | null = null
  try {
    remembered = localStorage.getItem(REMEMBER)
  } catch {
    remembered = null
  }
  if (remembered) {
    const tryRestore = () => {
      const wallet = registry?.get().find((w) => w.name === remembered && isSolana(w))
      if (wallet && !active) connectTo(wallet, true).catch(() => {})
    }
    tryRestore()
    registry.on('register', tryRestore)
  }
}

export async function connectWallet(name: string): Promise<void> {
  const wallet = registry?.get().find((w) => w.name === name && isSolana(w))
  if (!wallet) {
    walletStore.set((s) => ({ ...s, error: `${name} is no longer available in this browser.` }))
    return
  }
  walletStore.set((s) => ({ ...s, status: 'connecting', error: null }))
  try {
    await connectTo(wallet, false)
  } catch (e) {
    const text = e instanceof Error ? e.message : ''
    const declined = /reject|denied|declin|cancel|closed/i.test(text)
    walletStore.set((s) => ({ ...s, status: 'disconnected', error: declined ? 'The connection was declined in the wallet.' : text || 'The wallet did not connect.' }))
  }
}

export async function disconnectWallet(): Promise<void> {
  const current = active
  active = null
  current?.off?.()
  try {
    localStorage.removeItem(REMEMBER)
  } catch {
    // nothing to forget
  }
  walletStore.set((s) => ({ ...s, status: 'disconnected', walletName: null, walletIcon: null, address: null, mainnet: false, canSignMessage: false, error: null }))
  try {
    await (current?.wallet.features as Partial<StandardDisconnectFeature> | undefined)?.['standard:disconnect']?.disconnect()
  } catch {
    // the app has already forgotten the account
  }
}

export const clearWalletError = () => walletStore.set((s) => (s.error ? { ...s, error: null } : s))

interface SignMessageFeature {
  'solana:signMessage': { signMessage: (...inputs: { account: WalletAccount; message: Uint8Array }[]) => Promise<readonly { signedMessage: Uint8Array; signature: Uint8Array }[]> }
}

/** Asks the connected wallet to sign a UTF-8 message. The wallet shows the text and the person approves it. */
export async function signMessage(text: string): Promise<Uint8Array> {
  if (!active) throw new Error('No wallet is connected.')
  const feature = (active.wallet.features as Partial<SignMessageFeature>)['solana:signMessage']
  if (!feature) throw new Error(`${active.wallet.name} cannot sign messages.`)
  const [result] = await feature.signMessage({ account: active.account, message: new TextEncoder().encode(text) })
  if (!result) throw new Error('The wallet returned no signature.')
  return result.signature
}
