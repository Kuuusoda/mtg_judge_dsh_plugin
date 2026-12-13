/**
 * Read-only access to the judge corpus under `<materials>/`, with one-shot lazy
 * loading. Every loader resolves once per plugin process and is shared by all
 * tool calls; a failed load is forgotten so the next call retries.
 */

import { readFile, readdir, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Directory of the installed plugin package. */
export const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Resolve `materialsDir` relative to the plugin package so a moved or copied
 * checkout keeps working without configuration.
 * @param {string | undefined} configured
 * @returns {string}
 */
export function resolveMaterialsDir(configured) {
  if (typeof configured === 'string' && configured.trim().length > 0) return resolve(configured.trim())
  return resolve(packageDir, '..', '..', 'materials')
}

/**
 * Build every corpus reader bound to one materials directory.
 * @param {{ materialsDir: string, offline?: boolean }} options
 */
export function createDataLayer(options) {
  const materialsDir = resolveMaterialsDir(options.materialsDir)
  const cache = new Map()

  /** Memoize one async loader, dropping the entry when it rejects. */
  function once(key, load) {
    const existing = cache.get(key)
    if (existing !== undefined) return existing
    const pending = load().catch((error) => {
      cache.delete(key)
      throw error
    })
    cache.set(key, pending)
    return pending
  }

  /** Absolute path inside the materials directory. */
  function path(...segments) {
    return join(materialsDir, ...segments)
  }

  async function readJson(...segments) {
    const file = path(...segments)
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch (error) {
      throw new Error(`裁判材料缺失或损坏：${file}（${error.message}）。请先运行 npm run data（或 node plugin/mtg-judge/scripts/build-index.mjs）生成索引。`)
    }
  }

  /** Read an optional JSON asset without making older corpora fail to load. */
  async function optionalJson(...segments) {
    try {
      return await readJson(...segments)
    } catch {
      return {}
    }
  }

  /** Split a markdown file into lines, cached per file. */
  function lines(relativePath) {
    return once(`lines:${relativePath}`, async () => {
      const text = await readFile(path(relativePath), 'utf8')
      return text.split(/\r?\n/u)
    })
  }

  /**
   * Sorted `.md` file names of one corpus directory.
   * @param {string} tag stable cache key for this directory's filter
   * @param {string} relativeDir
   * @param {(name: string) => boolean} [filter]
   */
  function markdownFiles(tag, relativeDir, filter) {
    return once(`files:${tag}`, async () => {
      let entries
      try {
        entries = await readdir(path(relativeDir), { withFileTypes: true })
      } catch {
        return []
      }
      return entries
        .filter(entry => entry.isFile() && entry.name.endsWith('.md') && (filter === undefined || filter(entry.name)))
        .map(entry => entry.name)
        .sort()
    })
  }

  return {
    materialsDir,
    offline: options.offline === true,

    /** Share one derived-value loader between services. */
    memo: once,

    /** Compact oracle card index (`index/cards.json`). */
    cards() {
      return once('cards', () => readJson('index', 'cards.json'))
    },

    /** Compact English/Chinese name roster (`index/names.json`). */
    names() {
      return once('names', () => readJson('index', 'names.json'))
    },

    /** Community-maintained aliases such as "红月" or "约墓". */
    aliases() {
      return once('aliases', () => optionalJson('source', 'card_aliases.json'))
    },

    /** Rule number -> `{ file, line, text }` for the Comprehensive Rules. */
    ruleIndex() {
      return once('ruleIndex', () => readJson('source', 'cr_rule_index.json'))
    },

    /** Markdown line array for a materials-relative path such as `cr/6.md`. */
    lines,

    /** Chapter/appendix files of one corpus directory. */
    markdownFiles,

    /** Concept pages with parsed title, tags, CR references, and body. */
    concepts() {
      return once('concepts', async () => {
        const files = await markdownFiles('concepts', 'concepts')
        const pages = []
        for (const file of files) {
          const all = await lines(`concepts/${file}`)
          const content = all.join('\n')
          const slug = file.replace(/\.md$/u, '')
          const titleMatch = /^#\s+(.+)$/mu.exec(content)
          const crRefs = [...new Set((content.match(/CR\s+(\d+(?:\.\d+[a-z]?)?)/giu) ?? [])
            .map(ref => ref.replace(/^CR\s+/iu, '')))]
          pages.push({
            slug,
            title: titleMatch ? titleMatch[1].trim() : slug,
            crRefs,
            content,
          })
        }
        return pages
      })
    },

    /** Read one cached Scryfall rulings payload, if it is still fresh. */
    async readRulings(scryfallId, ttlSeconds) {
      const file = path('source', 'scryfall_rulings', `${scryfallId}.json`)
      try {
        const info = await stat(file)
        if (Date.now() - info.mtimeMs > ttlSeconds * 1000) return undefined
        return JSON.parse(await readFile(file, 'utf8'))
      } catch {
        return undefined
      }
    },

    /** Persist a rulings payload next to the shipped cache. */
    async writeRulings(scryfallId, payload) {
      const dir = path('source', 'scryfall_rulings')
      try {
        await mkdir(dir, { recursive: true })
        await writeFile(join(dir, `${scryfallId}.json`), JSON.stringify(payload, undefined, 2), 'utf8')
      } catch {
        // A read-only corpus must not fail the lookup: the network answer still counts.
      }
    },
  }
}
