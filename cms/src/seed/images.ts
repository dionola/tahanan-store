import { mkdir } from 'fs/promises'
import path from 'path'
import sharp from 'sharp'

const PALETTES = [
  ['#e9e2d4', '#c8b89e'],
  ['#d9e4df', '#9ab5a9'],
  ['#e8ddd3', '#c7a58c'],
  ['#e4e0d6', '#a9a48f'],
  ['#dfe2e8', '#9ba6b8'],
  ['#eadfd9', '#c3a49b'],
]

const ASSET_DIR = path.resolve(process.cwd(), '.seed-assets')

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function productImagePath(
  title: string,
  slug: string,
  index: number,
): Promise<string> {
  await mkdir(ASSET_DIR, { recursive: true })
  const file = path.join(ASSET_DIR, `${slug}-${index}.png`)
  const [light, dark] = PALETTES[(slug.length + index) % PALETTES.length]
  const angle = index === 0 ? '22%' : '78%'
  const words = escapeXml(title)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${light}" />
        <stop offset="100%" stop-color="${dark}" />
      </linearGradient>
      <radialGradient id="glow" cx="${angle}" cy="35%" r="55%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.55" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="1200" height="1500" fill="url(#bg)" />
    <rect width="1200" height="1500" fill="url(#glow)" />
    <rect x="90" y="90" width="1020" height="1320" fill="none" stroke="#1c1c18" stroke-opacity="0.22" stroke-width="2" />
    <text x="120" y="1260" font-family="Helvetica, Arial, sans-serif" font-size="34" letter-spacing="8" fill="#1c1c18" fill-opacity="0.62">TINDAHAN / ${String(index + 1).padStart(2, '0')}</text>
    <text x="120" y="1330" font-family="Georgia, serif" font-size="64" fill="#1c1c18">${words}</text>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(file)
  return file
}
