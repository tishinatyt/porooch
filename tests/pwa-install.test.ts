import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const main = fs.readFileSync('src/main.tsx', 'utf8')
const installer = fs.readFileSync('src/components/PwaInstall.tsx', 'utf8')
const promptStore = fs.readFileSync('src/lib/pwaInstallPrompt.ts', 'utf8')

test('install prompt is captured globally before the React app mounts', () => {
  assert.match(main, /initializePwaInstallPrompt\(\)/)
  assert.ok(main.indexOf('initializePwaInstallPrompt()') < main.indexOf('createRoot('))
  assert.match(promptStore, /addEventListener\('beforeinstallprompt'/)
  assert.match(promptStore, /event\.preventDefault\(\)/)
})

test('profile install button stays visible until standalone and offers manual Android and iOS instructions', () => {
  assert.match(installer, /if \(installed\) return null/)
  assert.doesNotMatch(installer, /if \(!available\) return null/)
  assert.match(installer, /if \(!await runInstallPrompt\(\)\) setHelp\('android'\)/)
  assert.match(installer, /const androidHelp =/)
  assert.match(installer, /const iosHelp =/)
})

test('interface text is real Ukrainian, never \\u escapes that JSX would print literally', () => {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${dir}/${entry.name}`] : [])
  const escaped = walk('src').filter(file => /\\u04[0-9a-f]{2}/i.test(fs.readFileSync(file, 'utf8')))
  assert.deepEqual(escaped, [])
  assert.match(installer, /Poruch завжди поруч — встановіть застосунок/)
})

test('a missing file of an old release reloads the page once, not in a loop', async () => {
  const { isStaleChunkError, reloadForNewRelease } = await import('../src/components/AppErrorBoundary.tsx')
  assert.equal(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://poruch.fun/assets/Admin-x.js')), true)
  assert.equal(isStaleChunkError(new Error('Cannot read properties of undefined')), false)
  const store = new Map<string, string>()
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } }
  let reloads = 0
  const reload = () => { reloads++ }
  assert.equal(reloadForNewRelease(storage, 1_000_000, reload), true)
  assert.equal(reloadForNewRelease(storage, 1_030_000, reload), false, 'second failure within a minute shows the error screen instead')
  assert.equal(reloadForNewRelease(storage, 1_100_000, reload), true)
  assert.equal(reloads, 2)
})
