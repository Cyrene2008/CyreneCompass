import './sdkWorkerScope.js'
import translate from 'i18n-jsautotranslate'

const endpoint = 'https://api.translate.zvo.cn/translate.json'
const validText = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 2048
translate.language.local = 'english'
translate.log = () => {}
// request.translateText normally persists hash_<language>_<text> in localStorage.
// The native, encrypted catalog is the only persistent translation cache.
translate.storage.get = () => null
translate.storage.set = () => {}
translate.request.api.translate = endpoint

// The default SDK transport adds the page URL and browser language. Supply
// only the source language, target language and built-in UI text.
translate.request.post = async (url, data, done, fail) => {
  try {
    if (url !== endpoint) throw Error()
    const texts = JSON.parse(decodeURIComponent(data.text))
    const response = await fetch(endpoint, {
      method:'POST', credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', redirect:'error',
      body:new URLSearchParams({ from:data.from, to:data.to, text:JSON.stringify(texts) }),
    })
    if (!response.ok) throw Error()
    const reply = await response.json()
    if (reply.result !== 1 || reply.from !== data.from || reply.to !== data.to ||
        !Array.isArray(reply.text) || reply.text.length !== texts.length || !reply.text.every(validText)) throw Error()
    done(reply, data)
  } catch { fail() }
}

self.onmessage = ({ data: { to, texts } }) => {
  // The SDK keys its results by hash, so send identical source strings once.
  const unique = [...new Set(texts)]
  const indexes = new Map(unique.map((text, i) => [text, i]))
  // These keys live for one request; unlike a 32-bit persistent cache hash,
  // this map cannot drop one of two distinct source strings with a collision.
  translate.util.hash = text => indexes.get(text)
  try {
    translate.request.translateText({ from:'english', to, texts:unique }, reply => {
      self.postMessage({ ok:true, texts:texts.map(text => reply.text[indexes.get(text)]) })
    }, () => self.postMessage({ ok:false }))
  } catch { self.postMessage({ ok:false }) }
}
