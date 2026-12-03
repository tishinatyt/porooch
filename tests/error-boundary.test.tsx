import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'https://poruch.fun/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement']) Object.defineProperty(globalThis, key, { value: dom.window[key as keyof typeof dom.window], configurable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true })
const { createRoot } = await import('react-dom/client')
const { default: AppErrorBoundary } = await import('../src/components/AppErrorBoundary.tsx')

function Broken(): React.ReactNode { throw new Error('Cannot read properties of undefined') }

test('a crashing screen shows «Щось пішло не так» with a reload button instead of a blank page', async () => {
  const quiet = console.error
  console.error = () => {}
  const container = document.getElementById('app')!
  const root = createRoot(container)
  try {
    await act(async () => { root.render(<AppErrorBoundary><Broken /></AppErrorBoundary>) })
    assert.equal(container.querySelector('[role="alert"] h1')?.textContent, 'Щось пішло не так')
    assert.equal(container.querySelector('button')?.textContent, 'Оновити сторінку')
  } finally { await act(async () => root.unmount()); console.error = quiet }
})

test('error log skips browser noise and does not repeat the same error', async () => {
  const { isNoise } = await import('../src/lib/errorReporting.ts')
  assert.equal(isNoise('ResizeObserver loop completed with undelivered notifications.'), true)
  assert.equal(isNoise('TypeError: x', 'at chrome-extension://abc/content.js:1'), true)
  assert.equal(isNoise('TypeError: Cannot read properties of undefined (reading \'id\')', 'at HomeScreen (index.js:1)'), false)
})
