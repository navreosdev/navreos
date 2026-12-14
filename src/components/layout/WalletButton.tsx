'use client'

import { Wallet as WalletIcon } from 'lucide-react'
import { useState } from 'react'

import { Modal } from '@/components/ui/Modal'
import { useWallet } from '@/hooks/use-wallet'
import { shortAddress } from '@/lib/format'
import { clearWalletError, connectWallet, disconnectWallet } from '@/lib/solana/wallet'

export function WalletButton({ compact = false }: { compact?: boolean }) {
  const w = useWallet()
  const [open, setOpen] = useState(false)
  const connected = w.status === 'connected' && w.address
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`btn btn-sm ${connected ? '' : 'btn-amber'}`} data-testid="wallet-button" aria-haspopup="dialog">
        <WalletIcon size={12} />
        {connected ? shortAddress(w.address as string) : compact ? 'WALLET' : 'CONNECT WALLET'}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={connected ? 'wallet linked' : 'link a solana wallet'} code="WLT">
        {connected ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              {/* wallet icons are data: URLs handed over by the wallet itself; there is nothing to optimise */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {w.walletIcon && <img src={w.walletIcon} alt="" width={28} height={28} className="border border-line" />}
              <div>
                <div className="text-ph">{w.walletName}</div>
                <div className="num break-all text-xs text-dim">{w.address}</div>
              </div>
            </div>
            <div className="text-xs text-mute">{w.mainnet ? 'Account on Solana mainnet.' : 'This account does not list Solana mainnet among its chains.'} The wallet is asked to sign only when you confirm a live order; paper trading never uses it.</div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-sm btn-red" onClick={() => void disconnectWallet().then(() => setOpen(false))}>
                disconnect
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
                close
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-dim">Wallets that implement the Wallet Standard (Phantom, Solflare, Backpack and others) appear here when installed. Connecting shares your public address only.</p>
            {!w.ready && <div className="label">looking for wallets…</div>}
            {w.ready && w.options.length === 0 && <div className="border border-dashed border-line p-3 text-xs text-mute">No Solana wallet found in this browser. Install one and reload.</div>}
            <ul className="space-y-1">
              {w.options.map((o) => (
                <li key={o.name}>
                  <button type="button" disabled={w.status === 'connecting'} onClick={() => void connectWallet(o.name)} className="flex w-full items-center gap-3 border border-line px-3 py-2 text-left hover:border-ph2 hover:bg-ph/5 disabled:opacity-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {o.icon ? <img src={o.icon} alt="" width={22} height={22} /> : <WalletIcon size={18} />}
                    <span className="text-ink">{o.name}</span>
                    <span className="ml-auto text-[0.65rem] text-mute">{o.mainnet ? 'MAINNET' : 'OTHER NET'}</span>
                  </button>
                </li>
              ))}
            </ul>
            {w.status === 'connecting' && <div className="label cursor">waiting for the wallet</div>}
            {w.error && (
              <div role="alert" className="flex items-start gap-2 border border-red/50 p-2 text-xs text-red">
                <span className="flex-1">{w.error}</span>
                <button type="button" className="text-mute hover:text-ink" onClick={clearWalletError}>
                  ×
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
