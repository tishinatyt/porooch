import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const teal = [15, 76, 76, 255]
const white = [255, 255, 255, 255]
const path = 'M163 115h59v35c21-27 51-41 91-41 75 0 125 56 125 136s-53 136-131 136c-35 0-62-11-84-35v104h-60V115zm131 322c45 0 72-32 72-77s-27-77-72-77-72 32-72 77 27 77 72 77z'

function inside(x, y) {
  // The mark is a centered lowercase “p”: stem plus a white ring and bowl.
  const stem = x >= 163 && x < 222 && y >= 115 && y < 450
  const dx = x - 294, dy = y - 333
  const outer = dx * dx + dy * dy <= 125 * 125
  const inner = dx * dx + dy * dy < 66 * 66
  return stem || (outer && !inner)
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const name = Buffer.from(type)
  const size = Buffer.alloc(4); size.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([size, name, data, crc])
}

function makePng(size) {
  const rows = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    rows[row] = 0
    for (let x = 0; x < size; x++) {
      const sx = ((x + 0.5) / size) * 512
      const sy = ((y + 0.5) / size) * 512
      const color = inside(sx, sy) ? white : teal
      const i = row + 1 + x * 4
      rows.set(color, i)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4)
  header[8] = 8; header[9] = 6
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-512-maskable.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(`../public/icons/${file}`, import.meta.url), makePng(size))
}
