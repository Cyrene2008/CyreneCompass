export const xnx3Endpoint = 'https://api.translate.zvo.cn/translate.json'
const edgeEndpoint = 'https://edge.microsoft.com/translate/translatetext'
const validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 2048
const lower = value => typeof value === 'string' ? value.toLowerCase() : ''

// Upstream requests zh-CHT; Microsoft returns its modern name, zh-Hant.
function edgeLanguage(value) {
  const code = lower(value)
  return code === 'zh-cht' ? 'zh-hant' : code
}

async function post(url, body, headers) {
  const response = await fetch(url, {
    method:'POST', body, headers, credentials:'omit', referrerPolicy:'no-referrer',
    cache:'no-store', redirect:'error', signal:AbortSignal.timeout(5000),
  })
  if (!response.ok) throw Error('Translation service unavailable')
  return response.json()
}

async function edge({ code, texts }) {
  const url = new URL(edgeEndpoint)
  url.search = new URLSearchParams({ from:'en', to:code, isEnterpriseClient:'false' })
  const rows = await post(url, JSON.stringify(texts), { 'Content-Type':'application/json' })
  if (!Array.isArray(rows) || rows.length !== texts.length) throw Error('Incomplete Edge translation')
  return rows.map(row => {
    const translations = row?.translations
    if (!Array.isArray(translations) || translations.length !== 1) throw Error('Invalid Edge result')
    const item = translations[0]
    if (edgeLanguage(item?.to) !== edgeLanguage(code) || !validText(item?.text)) throw Error('Unexpected Edge translation')
    return item.text
  })
}

async function xnx3({ target, texts }) {
  const reply = await post(xnx3Endpoint, new URLSearchParams({ from:'english', to:target, text:JSON.stringify(texts) }))
  if (reply?.result !== 1 || lower(reply.from) !== 'english' || lower(reply.to) !== target ||
      !Array.isArray(reply.text) || reply.text.length !== texts.length || !reply.text.every(validText)) {
    throw Error('Unexpected xnx3 translation')
  }
  return reply.text
}

// One worker serves one catalog refresh. Each batch tries at most two routes
// (5 seconds each); a working fallback is tried first on the following batches.
export function createRoutes(languageMap) {
  let preferred = edge
  return async (target, texts) => {
    const code = Object.hasOwn(languageMap, target) && languageMap[target]
    if (typeof code !== 'string') throw Error('Unknown translation language')
    for (const route of [preferred, preferred === edge ? xnx3 : edge]) {
      try {
        const result = await route({ target, code, texts })
        preferred = route
        return result
      } catch { /* Try the other fixed endpoint. */ }
    }
    throw Error('Both translation services are unavailable')
  }
}
