// Derives every brand asset from the supplied artwork (brand-source.png, untouched): the logo at three sizes,
// the favicon, the Apple touch icon and the social card. The character is never redrawn, only resized.
import fs from 'node:fs'
import sharp from 'sharp'

const SRC = 'brand-source.png'
if (!fs.existsSync(SRC)) throw new Error(`${SRC} is missing: place the official NAVREOS artwork at the project root`)
fs.mkdirSync('public/brand', { recursive: true })

const meta = await sharp(SRC).metadata()
console.log(`source ${meta.width}x${meta.height}`)

for (const size of [512, 256, 96]) await sharp(SRC).resize(size, size, { fit: 'cover' }).png({ compressionLevel: 9 }).toFile(`public/brand/logo-${size}.png`)
await sharp(SRC).resize(48, 48, { fit: 'cover' }).png().toFile('src/app/icon.png')
await sharp(SRC).resize(180, 180, { fit: 'cover' }).png().toFile('src/app/apple-icon.png')

const W = 1200
const H = 630
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#050805"/>
  <g stroke="#16C95A" stroke-opacity="0.18" stroke-width="1">
    ${Array.from({ length: 24 }, (_, i) => `<line x1="${i * 50}" y1="0" x2="${i * 50}" y2="${H}"/>`).join('')}
    ${Array.from({ length: 13 }, (_, i) => `<line x1="0" y1="${i * 50}" x2="${W}" y2="${i * 50}"/>`).join('')}
  </g>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="#39FF78" stroke-width="2"/>
  <text x="110" y="150" font-family="Consolas, 'Courier New', monospace" font-size="22" fill="#78A889" letter-spacing="6">NAVREOS QUANT SYSTEM · SOLANA</text>
  <text x="110" y="270" font-family="Consolas, 'Courier New', monospace" font-size="96" font-weight="700" fill="#39FF78">NAVREOS</text>
  <text x="110" y="340" font-family="Consolas, 'Courier New', monospace" font-size="34" fill="#D4EBDD">DECODE THE NARRATIVE.</text>
  <text x="110" y="390" font-family="Consolas, 'Courier New', monospace" font-size="34" fill="#D4EBDD">TRADE THE MOMENTUM.</text>
  <text x="110" y="470" font-family="Consolas, 'Courier New', monospace" font-size="20" fill="#78A889">An intelligence operating system for markets that move on narratives.</text>
  <text x="110" y="540" font-family="Consolas, 'Courier New', monospace" font-size="18" fill="#16C95A">&gt; _</text>
</svg>`
const portrait = await sharp(SRC).resize(380, 380, { fit: 'cover' }).png().toBuffer()
await sharp(Buffer.from(svg))
  .composite([{ input: portrait, left: W - 380 - 90, top: (H - 380) / 2 }])
  .png({ compressionLevel: 9 })
  .toFile('public/brand/social-card.png')
console.log('brand assets written')
