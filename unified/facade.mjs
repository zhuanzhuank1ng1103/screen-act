// screen-act unified multi-engine action facade (used by the screen-act unified preset).
// Adapters: uia = native UIA semantic primitive; visual = orb-derived own action engine.
import { chooseEngine, chooseObservation } from './policy.mjs'
export function createActionFacade({ uia, visual }) {
  return {
    // One model-facing operation, regardless of backend. Adapters are injected for testability.
    // `features` lets a real caller pass probed engine facts without putting them in model input.
    async execute(action = {}, features = action) {
      const engine = chooseEngine({ uiaAvailable: features.uiaAvailable, actionableCount: features.actionableCount, visualOnly: features.visualOnly, taskNeedsVision: features.taskNeedsVision })
      const adapter = engine === 'uia' ? uia : visual
      if (!adapter || typeof adapter.execute !== 'function') {
        return { ok: false, engine, error: engine + ' engine unavailable' }
      }
      const r = await adapter.execute(action)
      // observe is itself an observation: report where it came from, not a follow-up need.
      const observationMode = action.act === 'observe'
        ? (engine === 'uia' ? 'uia' : (r?.observationMode ?? 'screenshot'))
        : chooseObservation({ engine, outcome: r?.ok === false ? 'error' : 'ok', uiChanged: r?.uiChanged ?? null, hasUia: r?.hasUia ?? (engine === 'uia'), uiaActionable: r?.uiaActionable ?? false, visualOnly: !!features.visualOnly, stale: r?.stale === true, needsVisualEvidence: r?.needsVisualEvidence === true })
      return { ...r, engine, observationMode }
    },
  }
}
