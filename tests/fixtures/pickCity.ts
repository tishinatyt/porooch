import { act } from 'react'

/** Types into the city combobox and clicks the matching suggestion, like a person would. */
export async function pickCity(container: HTMLElement, name: string, typed = name) {
  const input = container.querySelector<HTMLInputElement>('input[role="combobox"][aria-label="Місто"]')
  if (!input) throw Error('City combobox not found')
  const win = input.ownerDocument.defaultView!
  const setValue = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!
  await act(async () => { input.focus() })
  await act(async () => { setValue.call(input, typed); input.dispatchEvent(new win.Event('input', { bubbles: true })) })
  const option = [...container.querySelectorAll<HTMLElement>('[role="option"]')].find(item => item.querySelector('span > span')?.textContent === name)
  if (!option) throw Error(`City option ${name} not found for «${typed}»`)
  await act(async () => { option.click() })
}

/** Visible suggestion names, in order. */
export function cityOptions(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>('[role="option"]')].map(item => item.querySelector('span > span')?.textContent ?? '')
}
