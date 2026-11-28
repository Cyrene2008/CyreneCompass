import './sdkWorkerScope.js'
import translate from '../generated/translate-sdk.mjs'
import { englishMessages } from '../i18n.js'
import { createRoutes, xnx3Endpoint } from './translationRoutes.js'

const interfaceTexts = new Set(Object.values(englishMessages))
const languageMap = translate.service.edge.language.getMap()
const translateBatch = createRoutes(languageMap)
translate.language.local = 'english'
translate.log = () => {}
// request.translateText normally persists hash_<language>_<text> in localStorage.
// The native, encrypted catalog is the only persistent translation cache.
translate.storage.get = () => null
translate.storage.set = () => {}
translate.offline.fullExtract.isUse = false
translate.request.api.translate = xnx3Endpoint

// The default SDK transport adds the page URL and browser language. Supply
// only the source language, target language and built-in UI text.
translate.request.post = async (url, data, done, fail) => {
  try {
    if (url !== xnx3Endpoint || data.from !== 'english') throw Error('Unexpected SDK request')
    const texts = JSON.parse(decodeURIComponent(data.text))
    const text = await translateBatch(data.to, texts)
    done({ result:1, from:data.from, to:data.to, text }, data)
  } catch { fail() }
}

self.onmessage = ({ data }) => {
  const { texts } = data ?? {}
  const to = typeof data?.to === 'string' ? data.to.toLowerCase() : ''
  if (!Object.hasOwn(languageMap, to) || typeof languageMap[to] !== 'string' || !Array.isArray(texts) ||
      texts.length === 0 || texts.length > 24 || !texts.every(text => interfaceTexts.has(text))) {
    self.postMessage({ ok:false })
    return
  }
  // The pinned SDK returns results in input order. Translate shared labels once.
  const unique = [...new Set(texts)]
  const indexes = new Map(unique.map((text, i) => [text, i]))
  try {
    translate.request.translateText({ from:'english', to, texts:unique }, reply => {
      self.postMessage({ ok:true, texts:texts.map(text => reply.text[indexes.get(text)]) })
    }, () => self.postMessage({ ok:false }))
  } catch { self.postMessage({ ok:false }) }
}
