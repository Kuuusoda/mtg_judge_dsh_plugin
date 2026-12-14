import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Keep each test independent of the user's downloaded CR and rulings cache.
export const materialsDir = mkdtempSync(join(tmpdir(), 'mtg-judge-test-'))
process.once('exit', () => rmSync(materialsDir, { recursive: true, force: true }))
for (const path of ['cr', 'mtr', 'ipg', 'references', 'concepts', 'index',
  'source/current-cr.txt', 'source/card_aliases.json']) {
  cpSync(new URL('../materials/' + path, import.meta.url), join(materialsDir, path), {
    recursive: true, filter: file => !file.endsWith('.pdf'),
  })
}
cpSync(new URL('./fixtures/rulings', import.meta.url), join(materialsDir, 'source/scryfall_rulings'), {recursive:true})
