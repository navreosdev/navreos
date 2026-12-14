import type { NextConfig } from 'next'

/**
 * Security headers. The browser talks to this origin, to Pacifica's public market-data API (key-free, rate
 * limited per visitor address, so it is read from the browser rather than through one shared server address)
 * and to nothing else. Development adds 'unsafe-eval' (React refresh) and loopback hosts for the headless checks.
 */
const dev = process.env.NODE_ENV !== 'production'

const connect = ["'self'", 'https://api.pacifica.fi', 'wss://ws.pacifica.fi', dev ? 'http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*' : ''].filter(Boolean).join(' ')

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://coin-images.coingecko.com",
      "font-src 'self' data:",
      "worker-src 'self' blob:",
      `connect-src ${connect}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; '),
  },
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  images: { remotePatterns: [{ protocol: 'https', hostname: 'coin-images.coingecko.com' }] },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }]
  },
  /** The single-asset Perp Terminal moved from /markets to /perps when the Index Markets took /markets. */
  async redirects() {
    return [{ source: '/markets', has: [{ type: 'query', key: 'm', value: '(?<m>.*)' }], destination: '/perps?m=:m', permanent: true }]
  },
}

export default nextConfig
