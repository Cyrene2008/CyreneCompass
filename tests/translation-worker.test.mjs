import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { englishMessages as en } from '../src/i18n.js'

const edgeURL = 'https://edge.microsoft.com/translate/translatetext'
const xnx3URL = 'https://api.translate.zvo.cn/translate.json'
const labels = [en.about, en.general, en.about]
const success = { ok:true, texts:labels.map(text => '訳:' + text) }

async function open(t) {
  const worker = new Worker(new URL(import.meta.url))
  t.after(() => worker.terminate())
  assert.deepEqual((await once(worker, 'message'))[0], { ready:true, requests:[] })
  return async (to, scenarios = {}, texts = labels) => {
    const next = once(worker, 'message')
    worker.postMessage({ data:{ to, texts }, scenarios })
    return (await next)[0]
  }
}

if (isMainThread) {
  const { buildTranslateSdk } = await import('../scripts/build-translate-sdk.mjs')
  buildTranslateSdk()

  test('local SDK maps all 17 targets and accepts canonical response tags regardless of case', async t => {
    const send = await open(t)
    const expected = {
      chinese_traditional:'zh-CHT', japanese:'ja', korean:'ko', french:'fr', deutsch:'de', spanish:'es',
      italian:'it', portuguese:'pt', dutch:'nl', polish:'pl', russian:'ru', ukrainian:'uk',
      turkish:'tr', arabic:'ar', indonesian:'id', vietnamese:'vi', thai:'th',
    }
    for (const [id, code] of Object.entries(expected)) {
      const { reply, requests } = await send(id.toUpperCase())
      assert.deepEqual(reply, success, id)
      assert.equal(requests.length, 1, id)
      const req = requests[0]
      assert.equal(req.route, 'edge')
      assert.equal(req.code, code)
      assert.deepEqual(req.body, [en.about, en.general])
    }
  })

  test('fallback validates every row and remembers which route worked', async t => {
    const send = await open(t)
    let result = await send('japanese', { edge:'wrong-last-language' })
    assert.deepEqual(result.reply, success)
    assert.deepEqual(result.requests.map(r => r.route), ['edge', 'xnx3'])
    assert.deepEqual(result.requests[1].body, { from:'english', to:'japanese', text:JSON.stringify([en.about, en.general]) })
    result = await send('japanese')
    assert.deepEqual(result.requests.map(r => r.route), ['xnx3'])
    result = await send('japanese', { xnx3:'wrong-language' })
    assert.deepEqual(result.reply, success)
    assert.deepEqual(result.requests.map(r => r.route), ['xnx3', 'edge'])
    result = await send('japanese', { edge:'short', xnx3:'short' })
    assert.deepEqual(result.reply, { ok:false })
    assert.deepEqual(result.requests.map(r => r.route), ['edge', 'xnx3'])
  })

  test('requests time out within the outer batch deadline, and unavailable routes cannot supply a result', async t => {
    const send = await open(t)
    const result = await send('french', { edge:'timeout', xnx3:'timeout' })
    assert.deepEqual(result.reply, { ok:false })
    assert.deepEqual(result.requests.map(r => [r.route, r.aborted]), [['edge', true], ['xnx3', true]])
    assert.ok(result.requests.reduce((sum, r) => sum + r.budget, 0) < 12000)
    assert.deepEqual((await send('french', { edge:'http-error', xnx3:'http-error' })).reply, { ok:false })
  })

  test('no network call for private text, unknown targets, or too many labels', async t => {
    const send = await open(t)
    for (const [target, texts] of [['japanese', [en.general,'Private application path']], ['not_a_language',labels], ['french',Array(25).fill(en.about)]]) {
      assert.deepEqual(await send(target, {}, texts), { reply:{ ok:false }, requests:[] })
    }
  })
} else {
  let requests = [], scenarios = {}
  globalThis.self = globalThis
  Object.defineProperty(globalThis, 'localStorage', { get() { throw Error('Persistent browser storage access') } })
  globalThis.XMLHttpRequest = class { constructor() { throw Error('Unexpected default XHR transport') } }
  globalThis.importScripts = () => { throw Error('Unexpected external script') }
  const budgetBySignal = new WeakMap()
  const timeout = AbortSignal.timeout.bind(AbortSignal)
  AbortSignal.timeout = budget => {
    const signal = timeout(20)
    budgetBySignal.set(signal, budget)
    return signal
  }
  globalThis.fetch = async (url, options) => {
    const target = new URL(url)
    const { method, credentials, referrerPolicy, cache, redirect, body, signal } = options
    assert.deepEqual([method, credentials, referrerPolicy, cache, redirect], ['POST', 'omit', 'no-referrer', 'no-store', 'error'])
    const budget = budgetBySignal.get(signal)
    assert.ok(budget > 0 && budget <= 5000)
    const isEdge = target.origin + target.pathname === edgeURL
    const route = isEdge ? 'edge' : 'xnx3'
    if (!isEdge) assert.equal(target.href, xnx3URL)
    const payload = isEdge ? JSON.parse(body) : Object.fromEntries(body)
    const code = isEdge ? target.searchParams.get('to') : payload.to
    const texts = isEdge ? payload : JSON.parse(payload.text)
    if (isEdge) {
      assert.deepEqual(Object.fromEntries(target.searchParams), { from:'en', to:code, isEnterpriseClient:'false' })
      assert.equal(new Headers(options.headers).get('content-type'), 'application/json')
    }
    const req = { route, code, body:payload, budget }
    requests.push(req)
    const scenario = scenarios[route]
    if (scenario === 'http-error') return new Response(null, { status:503 })
    if (scenario === 'timeout') {
      await new Promise((_, reject) => signal.addEventListener('abort', () => { req.aborted = true; reject(signal.reason) }, { once:true }))
    }
    const translated = texts.map(text => '訳:' + text)
    if (scenario === 'short') translated.pop()
    if (!isEdge) return Response.json({ result:1, from:'English', to:scenario === 'wrong-language' ? 'russian' : code.toUpperCase(), text:translated })
    const to = code === 'zh-CHT' ? 'zh-Hant' : code.toUpperCase()
    return Response.json(translated.map((text, i) => ({ translations:[{ text, to:scenario === 'wrong-last-language' && i === translated.length - 1 ? 'RU' : to }] })))
  }
  await import('../src/workers/translationWorker.js')
  globalThis.postMessage = reply => { parentPort.postMessage({ reply, requests }); requests = [] }
  parentPort.on('message', message => { scenarios = message.scenarios; globalThis.onmessage({ data:message.data }) })
  parentPort.postMessage({ ready:true, requests })
}
