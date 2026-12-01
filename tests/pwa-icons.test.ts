import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const manifestConfig = fs.readFileSync('vite.config.ts', 'utf8')
const html = fs.readFileSync('index.html', 'utf8')
const generator = fs.readFileSync('scripts/generate-pwa-icons.ps1', 'utf8')

test('versioned PWA icons use the logo source and updated manifest and HTML references', () => {
  const icons = [
    ['icon-192-v2.png', 192],
    ['icon-512-v2.png', 512],
    ['icon-512-maskable-v2.png', 512],
    ['apple-touch-icon-v2.png', 180],
    ['favicon-v2.png', 96],
  ] as const

  for (const [file, size] of icons) {
    const png = fs.readFileSync(`public/icons/${file}`)
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    assert.equal(png.readUInt32BE(16), size, `${file} width`)
    assert.equal(png.readUInt32BE(20), size, `${file} height`)
  }

  for (const file of ['icon-192-v2.png', 'icon-512-v2.png', 'icon-512-maskable-v2.png'])
    assert.match(manifestConfig, new RegExp(file.replaceAll('.', '\\.')))

  assert.match(html, /icons\/favicon-v2\.png/)
  assert.match(html, /icons\/apple-touch-icon-v2\.png/)
  assert.match(generator, /public\/poruch-logo\.png/)
  assert.doesNotMatch(manifestConfig + html, /icons\/(?:icon-(?:192|512)(?:-maskable)?|apple-touch-icon)\.png|favicon\.svg/)
})
