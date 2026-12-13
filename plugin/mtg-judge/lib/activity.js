/**
 * What the panel shows on the right.
 *
 * Two things travel here: the latest single lookup (so the panel can follow the
 * conversation card by card) and a *brief* — the set of cards, rules and policy
 * sections one answer is built from, published by `mtg_brief` so a multi-card
 * interaction question has its material collected in one place.
 */

export function createActivityLog() {
  let revision = 0
  let entry = null
  let briefRevision = 0
  let brief = null

  return {
    /**
     * Publish one lookup.
     * @param {{ kind: 'card' | 'rule' | 'doc', name?: string, doc?: string, file?: string, id?: string, title?: string }} operation
     */
    record(operation) {
      revision += 1
      entry = { revision, at: Date.now(), ...operation }
    },

    /** Current revision and its entry, for polling callers. */
    read() {
      return { revision, entry }
    },

    /**
     * Publish the material collected for one answer.
     * @param {{
     *   question: string,
     *   cards: object[],
     *   rules: object[],
     *   docs: object[],
     *   unresolved: string[],
     * }} collection
     * @returns {object} the stored brief, revision included
     */
    publishBrief(collection) {
      briefRevision += 1
      brief = { revision: briefRevision, at: Date.now(), ...collection }
      return brief
    },

    /** Current brief, for polling callers. */
    readBrief() {
      return { revision: briefRevision, brief }
    },
  }
}
