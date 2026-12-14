// A Wallet Standard wallet for headless checks. It is injected into the page before the app loads and
// appears in the wallet picker like any other wallet.
//
//   mode 'reject'  : connects as `address` (read-only) and declines every signature, like a user pressing
//                    "Reject". Lets a real Pacifica account be viewed without any key.
//   mode 'binding' : forwards the message bytes to Node through the `__navSignMessage` binding; Node signs
//                    with a key that never enters the page and answers through `window.__navSignResolve`.
//
// The mode can be changed at run time: window.__navStub.mode = 'binding'.
export const STUB_WALLET_NAME = 'Nav Test Wallet'
/** The key the app remembers its wallet under (src/lib/solana/wallet.ts). */
export const REMEMBER_KEY = 'navreos:wallet'

export function stubWalletSource({ address, mode = 'reject', autoConnect = true }) {
  return `(() => {
  const ADDRESS = ${JSON.stringify(address)};
  const NAME = ${JSON.stringify(STUB_WALLET_NAME)};
  const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const decode = (text) => {
    let value = 0n;
    for (const ch of text) { const i = ALPHABET.indexOf(ch); if (i < 0) throw new Error('bad base58'); value = value * 58n + BigInt(i); }
    const out = new Uint8Array(32);
    for (let i = 31; i >= 0; i -= 1) { out[i] = Number(value & 0xffn); value >>= 8n; }
    return out;
  };
  const CHAINS = ['solana:mainnet', 'solana:devnet'];
  const account = { address: ADDRESS, publicKey: decode(ADDRESS), chains: CHAINS, features: ['solana:signTransaction', 'solana:signMessage'] };
  const listeners = new Set();
  const emit = () => { for (const fn of listeners) fn({ accounts: wallet.accounts }); };
  const pending = new Map();
  let seq = 0;
  window.__navSignResolve = (id, signedBase64, error) => {
    const entry = pending.get(id); if (!entry) return; pending.delete(id);
    if (error) { const e = new Error(error); e.code = 4001; entry.reject(e); return; }
    entry.resolve(Uint8Array.from(atob(signedBase64), (c) => c.charCodeAt(0)));
  };
  window.__navStub = { mode: ${JSON.stringify(mode)}, signRequests: 0, messageRequests: 0, lastMessage: null, connects: 0 };
  const declined = () => { const e = new Error('User rejected the request.'); e.code = 4001; return Promise.reject(e); };
  const signOne = (input) => {
    window.__navStub.signRequests += 1;
    return declined();
  };
  const signMessageOne = (input) => {
    window.__navStub.messageRequests += 1;
    window.__navStub.lastMessage = new TextDecoder().decode(input.message);
    if (window.__navStub.mode === 'reject' || typeof window.__navSignMessage !== 'function') return declined();
    return new Promise((resolve, reject) => {
      const id = String(++seq); pending.set(id, { resolve, reject });
      let bin = ''; for (const b of input.message) bin += String.fromCharCode(b);
      window.__navSignMessage(JSON.stringify({ id, message: btoa(bin) }));
    }).then((signature) => ({ signedMessage: input.message, signature }));
  };
  const wallet = {
    version: '1.0.0',
    name: NAME,
    icon: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0a0f0a"/><circle cx="16" cy="16" r="9" fill="#39ff14"/></svg>'),
    chains: CHAINS,
    accounts: [],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => { window.__navStub.connects += 1; wallet.accounts = [account]; emit(); return { accounts: wallet.accounts }; } },
      'standard:disconnect': { version: '1.0.0', disconnect: async () => { wallet.accounts = []; emit(); } },
      'standard:events': { version: '1.0.0', on: (event, listener) => { if (event !== 'change') return () => {}; listeners.add(listener); return () => listeners.delete(listener); } },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async (...inputs) => Promise.all(inputs.map(signOne)) },
      'solana:signMessage': { version: '1.0.0', signMessage: async (...inputs) => Promise.all(inputs.map(signMessageOne)) },
    },
  };
  const register = (api) => api.register(wallet);
  class RegisterEvent extends Event {
    constructor() { super('wallet-standard:register-wallet', { bubbles: false, cancelable: false, composed: false }); }
    get detail() { return register; }
  }
  try { window.dispatchEvent(new RegisterEvent()); } catch (e) { console.error('stub wallet register failed', e); }
  window.addEventListener('wallet-standard:app-ready', (event) => register(event.detail));
  ${autoConnect ? `try { window.localStorage.setItem(${JSON.stringify(REMEMBER_KEY)}, NAME); } catch {}` : `try { window.localStorage.removeItem(${JSON.stringify(REMEMBER_KEY)}); } catch {}`}
})();`
}
