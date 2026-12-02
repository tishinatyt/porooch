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
