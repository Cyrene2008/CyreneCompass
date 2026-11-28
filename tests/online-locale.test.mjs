import test from 'node:test'
import assert from 'node:assert/strict'
import { englishMessages, translate } from '../src/i18n.js'
import { japaneseMessages } from '../src/locales/ja.js'
import { isOnlineLanguage, refreshLocale, matchingEntries } from '../src/utils/onlineLocale.js'

const language = 'fr'

test('Japanese is complete and available on the very first offline launch', () => {
  assert.equal(isOnlineLanguage('ja'), false)
  assert.deepEqual(Object.keys(japaneseMessages).sort(), Object.keys(englishMessages).sort())
  for (const key of Object.keys(englishMessages)) {
    assert.ok(japaneseMessages[key]?.trim())
    assert.equal(translate('ja', key), japaneseMessages[key])
  }
  assert.equal(translate('ja', 'settings'), '設定')
})

test('one worker handles every catalog batch and is stopped even when the refresh is cancelled during a cache write', async t => {
  const instances = []
  const original = globalThis.Worker
  t.after(() => { if (original) globalThis.Worker = original; else delete globalThis.Worker })
  globalThis.Worker = class {
    batches = 0
    stopped = false
    constructor() { instances.push(this) }
    postMessage({ texts }) { this.batches++; queueMicrotask(() => this.onmessage({ data:{ ok:true, texts } })) }
    terminate() { this.stopped = true }
  }
  await run({ save:async () => {} })
  assert.equal(instances.length, 1)
  assert.equal(instances[0].batches, Math.ceil(Object.keys(englishMessages).length / 24))
  assert.ok(instances[0].stopped)
  const session = new AbortController()
  await run({ signal:session.signal, save:async () => {
    session.abort()
    assert.ok(instances[1].stopped)
  } })
  assert.equal(instances[1].batches, 1)
  let phase
  await run({ source:{ privateLabel:'Private user configured item' }, publish:(_, status) => { phase = status } })
  assert.equal(phase, 'translationFallback')
  assert.equal(instances.length, 2)
})

function run(overrides) {
  return refreshLocale({ language, source: englishMessages, signal: new AbortController().signal,
    cached: {}, publish() {}, save: assert.fail, ...overrides })
}

test('one language choice prepares even unseen pages; a fresh offline session keeps them', async () => {
  let disk
  const sources = []
  await run({ request: async (_, texts) => { sources.push(...texts); return texts.map(s => '訳:' + s) },
    save: async pack => { disk = structuredClone(pack) } })
  assert.deepEqual(sources.sort(), Object.values(englishMessages).sort())
  assert.equal(disk.entries.settings.text, 'Paramètres')
  const cached = matchingEntries(disk, language, englishMessages)
  let final
  await run({ cached, request: async () => { throw Error('offline') },
    publish: (entries, phase) => { final = { entries, phase } } })
  assert.equal(final.phase, 'translationOffline')
  for (const key of ['about','contributors','actions','iconLibrary','cropBallImage','releaseToLaunch'])
    assert.equal(final.entries[key].text, '訳:' + englishMessages[key])
})

test('a changed source is not served stale and incomplete batches do not erase good entries', async () => {
  const source = { settings:'Settings', about:'About this app', newKey:'Try again' }
  const cached = matchingEntries({ version:1, language, entries:{
    settings:{ source:'Settings', text:'Décors' }, about:{ source:'About', text:'À propos' }
  } }, language, source)
  assert.equal(cached.about, undefined)
  let final
  await run({ source, cached, request: async () => ['部分'], publish:(entries, phase) => { final = { entries, phase } } })
  assert.equal(final.entries.settings.text, 'Paramètres')
  assert.equal(final.entries.newKey, undefined)
  assert.equal(final.phase, 'translationOffline')
})

test('first-time offline uses English, and a late reply cannot switch a user back to a previous language', async () => {
  let phase
  await run({ request: async () => { throw Error('offline') }, publish:(_, p) => { phase = p } })
  assert.equal(phase, 'translationFallback')
  const switchLanguage = new AbortController()
  await run({ signal:switchLanguage.signal, request:async (_, texts) => { switchLanguage.abort(); return texts }, publish:assert.fail })
})

test('closing midway saves the completed batch, and next startup requests missing text first', async () => {
  const session = new AbortController()
  let disk
  await run({ signal:session.signal, request:async (_, texts) => texts.map(s => '訳:' + s),
    save: async pack => { disk = structuredClone(pack); session.abort() } })
  assert.equal(Object.keys(disk.entries).length, 24)
  const cached = matchingEntries(disk, language, englishMessages)
  let first
  await run({ cached, request:async (_, texts) => { first = texts; throw Error('offline') } })
  const known = new Set(Object.values(cached).map(entry => entry.source))
  assert.ok(first.every(text => !known.has(text)))
})
