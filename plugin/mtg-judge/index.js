/**
 * MTG Judge Handbook: registers the rules, card, name, rulings, and tournament-policy
 * tools over the local corpus in `materials/`.
 *
 * Configuration (all optional), set on this row in `cordis.patch.yml`:
 *   materialsDir  path to the corpus; defaults to `<package>/../../materials`
 *   offline       true disables every Scryfall lookup
 */

import { createDataLayer, resolveMaterialsDir } from './lib/data.js'
import { createCardService } from './lib/cards.js'
import { createRuleService } from './lib/rules.js'
import { createDocService } from './lib/docs.js'
import { createRulingsService } from './lib/rulings.js'
import { createToolDefinitions } from './lib/tools.js'
import { createJudgeApi } from './lib/http.js'
import { createActivityLog } from './lib/activity.js'

export const name = 'mtg-judge'

/** The tool registry is the only required service. */
export const inject = ['tools']

/**
 * Register every judge tool in the plugin's scope.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ materialsDir?: string, offline?: boolean }} [config]
 */
export function apply(ctx, config) {
  const settings = config ?? {}
  const data = createDataLayer({
    materialsDir: resolveMaterialsDir(settings.materialsDir),
    offline: settings.offline === true,
  })
  const cards = createCardService(data)
  const services = {
    rules: createRuleService(data),
    cards,
    docs: createDocService(data),
    rulings: createRulingsService(data, cards),
    activity: createActivityLog(),
  }
  const definitions = createToolDefinitions(services)
  for (const definition of definitions) {
    ctx.effect(() => ctx.tools.register(definition))
  }

  // The right-Sidebar panel reads the same services over one JSON route. A profile
  // without a web server (CLI, headless) simply gets no panel.
  ctx.inject(['webServer'], (scoped) => {
    const api = createJudgeApi({ data, ...services })
    scoped.effect(() => scoped.webServer.register({
      kind: 'prefix',
      path: '/mtg-judge/api',
      resource: request => api.resource(request),
    }), 'mtg-judge: panel API')
  })
}
