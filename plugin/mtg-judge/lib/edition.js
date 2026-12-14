import { readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const rulesPage = 'https://magic.wizards.com/en/rules'
const day = 86400000
const baseline = 'current-cr.txt'
export const cacheFile = baseline + '.cache'

export function parseCR(text) {
  const lines = text.split(/\r?\n/).map(s => s.trim())
  const date = lines.slice(0, 10).join(' ').match(/effective as of (\w+ \d+, \d{4})/i)?.[1]
  if (!date) throw Error('无法识别 CR 生效日期')
  const version = new Date(date + ' UTC').toISOString().slice(0, 10)
  const first = lines.indexOf('Credits')
  const end = lines.lastIndexOf('Glossary')
  const map = new Map()
  let current
  for (let i = first + 1; i < end; i++) {
    const line = lines[i]
    if (!line || /^\d\. /.test(line)) continue
    const match = /^(\d{3}(?:\.\d+[a-z]*)?)\.?\s+(.+)$/.exec(line)
    if (!match) {
      if (current) current.extra.push(line)
      continue
    }
    const [, number, english] = match
    if (map.has(number)) throw Error('重复的 CR 编号 ' + number)
    current = { number, english, extra: [], file: 'cr/' + number[0] + '.md', line: i + 1 }
    map.set(number, current)
  }
  if (first < 0 || map.size < 3000 || !map.has('100.1') || !map.has('903.1')) throw Error('CR 文件不完整')
  return { map, version }
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' })
  if (!response.ok) throw Error(String(response.status))
  return response.text()
}

// Both the CLI and the plugin write only the disposable local edition.
export async function saveEdition(sourceDir, text, expectedDate) {
  const updated = parseCR(text)
  if (updated.version !== expectedDate || updated.version > new Date().toISOString().slice(0, 10)) {
    throw Error('CR 生效日不符或尚未生效')
  }
  const path = join(sourceDir, cacheFile)
  const tmp = path + '.' + randomUUID()
  try {
    await writeFile(tmp, text)
    await rename(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
  return updated
}

// Only accept a dated official TXT linked from the rules page. Never roll back
// a working edition on a stale CDN response or replace it with a partial file.
export function editionReader(data) {
  const sourceDir = join(data.materialsDir, 'source')
  let pending, expires = 0
  async function read() {
    let local = { ...parseCR(await readFile(join(sourceDir, baseline), 'utf8')), source: 'source/' + baseline }
    try {
      const cached = parseCR(await readFile(join(sourceDir, cacheFile), 'utf8'))
      if (cached.version > local.version && cached.version <= new Date().toISOString().slice(0, 10)) {
        local = { ...cached, source: 'source/' + cacheFile }
      }
    } catch { /* Missing or incomplete cache: the shipped baseline is still usable. */ }
    if (data.offline) return { ...local, status: 'offline' }
    try {
      const html = await download(rulesPage)
      const link = html.match(/https:\/\/media\.wizards\.com\/\d{4}\/downloads\/MagicCompRules(?: |%20|_)?(\d{8})\.txt/i)
      if (!link) throw Error('未找到英文 CR')
      const date = link[1].replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
      if (date === local.version) return { ...local, status: 'checked' }
      if (date < local.version || date > new Date().toISOString().slice(0, 10)) throw Error('生效日待核对')
      const text = await download(link[0])
      try {
        const updated = await saveEdition(sourceDir, text, date)
        return { ...updated, source: 'source/' + cacheFile, status: 'checked' }
      } catch (error) {
        if (!error.code) throw error
        // A read-only installation still uses the validated live edition.
        return { ...parseCR(text), source: link[0], status: 'checked' }
      }
    } catch {
      return { ...local, status: 'unverified' }
    }
  }
  return async () => {
    if (!pending || Date.now() >= expires) {
      expires = Infinity
      pending = read().then(result => {
        expires = Date.now() + (result.status === 'unverified' ? 300000 : day)
        return result
      }, error => { expires = 0; throw error })
    }
    return pending
  }
}
