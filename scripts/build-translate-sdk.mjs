import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Review these pins together when changing the upstream revision.
const commit = '4e5a7b571b8a5b2536ebc020071d9c6caf46ec8d'
const version = '4.1.62.20261126'
const files = [
  { git: 'translate.js/translate.js', local: 'vendor/xnx3-translate/translate.js', sha256: '3697866b20635e6b6d363aa049d9310fdc5fcba7bbfcdbaba6aecf10ca92e496' },
  { git: 'LICENSE', local: 'public/licenses/xnx3-translate.txt', sha256: '6b86f08a25b6732954ba53c49e7428110a2969e6ee76f081cd7db30f1d205423' },
]
const project = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(project, 'src/generated/translate-sdk.mjs')

function verify(file, bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
    throw new Error('Upstream SHA-256 mismatch: ' + file.git + ' @ ' + commit)
  }
  return bytes
}

// Read Git blobs rather than checkout files: autocrlf must not change a byte.
function syncFromGit(repo) {
  const blobs = files.map(file => verify(file, execFileSync('git', ['-C', repo, 'cat-file', 'blob', commit + ':' + file.git], { maxBuffer: 8 * 1024 * 1024 })))
  files.forEach((file, i) => {
    const dest = resolve(project, file.local)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, blobs[i])
  })
}

export function buildTranslateSdk() {
  const [sourceBytes] = files.map(file => verify(file, readFileSync(resolve(project, file.local))))
  const source = sourceBytes.toString('utf8')
  // Everything after this upstream marker is for ordinary web pages: a delayed
  // banner, automatic DOM initialization, and the UMD/global export.
  const marker = '/*js copyright-notice start*/'
  // The marked "dispose" feature translates JavaScript expressions with eval.
  // Only plain UI strings are accepted by the worker, so leave that feature out.
  const jsStart = '/*js dispose start*/'
  const jsEnd = '/*js dispose end*/'
  const [start, stop, end] = [jsStart, jsEnd, marker].map(label => {
    const pos = source.indexOf(label)
    if (pos < 0 || pos !== source.lastIndexOf(label)) throw new Error('Unexpected upstream marker: ' + label)
    return pos
  })
  if (!(start < stop && stop < end) || !source.includes("version: '" + version + "'")) {
    throw new Error('Review the translate.js worker entry point for ' + commit)
  }
  const banner = '/*! xnx3/translate ' + version + ' @ ' + commit + ' | MIT | /licenses/xnx3-translate.txt */\n'
  const module = banner + source.slice(0, start) + source.slice(stop + jsEnd.length, end) + '\nexport default translate;\n'
  if (existsSync(output) && readFileSync(output, 'utf8') === module) return
  mkdirSync(dirname(output), { recursive: true })
  const temp = output + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, module)
    renameSync(temp, output)
  } finally {
    rmSync(temp, { force: true })
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2)
  if (args.length === 2 && args[0] === '--sync-from') syncFromGit(args[1])
  else if (args.length) throw new Error('Usage: node scripts/build-translate-sdk.mjs [--sync-from <upstream Git checkout>]')
  buildTranslateSdk()
  console.log('Built local translate.js ' + version + ' @ ' + commit.slice(0, 12))
}
