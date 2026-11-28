import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { searchIconPage, ICON_PAGE_SIZE } from '../src/utils/iconSearch.js'
import { createThemeVariables, DEFAULT_ACCENT } from '../src/theme.js'

const library = JSON.parse(readFileSync(new URL('../src/fluent-icons.json', import.meta.url)))
const icons = Object.keys(library.icons).map(name => `fluent:${name}`)

test('all bundled icons remain reachable without mounting the entire library', () => {
  const first = searchIconPage(icons, '')
  assert.equal(first.names.length, ICON_PAGE_SIZE)
  const pages = Array.from({ length: first.pageCount }, (_, i) => searchIconPage(icons, '', i + 1).names)
  assert.deepEqual(pages.flat(), icons)
  assert.deepEqual(searchIconPage(icons, icons.at(-1).toUpperCase(), 100).names, [icons.at(-1)])
  assert.equal(searchIconPage(icons, 'unavailable keyword').pageCount, 0)
})

const luminance = hex => {
  const [r, g, b] = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  return r * .2126 + g * .7152 + b * .0722
}
const readable = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5
test('small contributor text, links and accent controls keep readable contrast', () => {
  for (const dark of [false, true]) for (const neutral of [false, true]) {
    for (const accent of [DEFAULT_ACCENT, '#0078d4', '#00ffff', '#ffff00', '#0011ff', '#ffffff', '#000000']) {
      const vars = createThemeVariables(accent, dark, neutral)
      for (const name of ['--text-primary', '--text-muted', '--text-link']) {
        assert.ok(readable(luminance(vars[name]), luminance(vars['--bg-card-solid'])), `${name}: ${accent}, dark=${dark}`)
      }
      assert.ok(readable(luminance(vars['--text-on-accent']), luminance(vars['--accent'])))
    }
  }
})
