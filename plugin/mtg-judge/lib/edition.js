import { readFile, writeFile, rename } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

export const rulesPage = 'https://magic.wizards.com/en/rules'
const day = 86400000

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

// Only accept a dated official TXT linked from the rules page. Never roll back
// a working edition on a stale CDN response or replace it with a partial file.
export function editionReader(data) {
  const path = data.materialsDir + '/source/current-cr.txt'
  let pending, expires = 0
  async function read() {
    const local = parseCR(await readFile(path, 'utf8'))
    if (data.offline) return { ...local, status: 'offline' }
    try {
      const html = await download(rulesPage)
      const link = html.match(/https:\/\/media\.wizards\.com\/\d{4}\/downloads\/MagicCompRules(?: |%20|_)?(\d{8})\.txt/i)
      if (!link) throw Error('未找到英文 CR')
      const date = link[1].replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
      if (date === local.version) return { ...local, status: 'checked' }
      if (date < local.version || date > new Date().toISOString().slice(0, 10)) throw Error('生效日待核对')
      const text = await download(link[0])
      const updated = parseCR(text)
      if (updated.version !== date) throw Error('生效日不符')
      try {
        const tmp = path + '.' + randomUUID()
        await writeFile(tmp, text)
        await rename(tmp, path)
      } catch { /* A read-only installation still uses the live edition. */ }
      return { ...updated, status: 'checked' }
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
