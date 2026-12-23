// screen-act unified adaptive multi-engine action policy (used by the screen-act unified preset).
// Goal: UIA/semantic fast path first; screenshots are fallback, not default after every action.
export function chooseEngine(features = {}) {
  const { uiaAvailable = false, actionableCount = 0, visualOnly = false, taskNeedsVision = false } = features
  if (visualOnly || taskNeedsVision) return 'visual'
  if (uiaAvailable && actionableCount > 0) return 'uia'
  return 'visual'
}
// Return the cheapest observation that can decide the next step. Inputs must be actual observations/signals, not guesses.
export function chooseObservation(s = {}) {
  const { engine = 'uia', outcome = 'ok', uiChanged = null, hasUia = false, uiaActionable = false, visualOnly = false, stale = false, needsVisualEvidence = false } = s
  if (outcome === 'error' || stale) return 'screenshot'
  if (visualOnly || needsVisualEvidence) return 'screenshot'
  if (engine === 'visual') {
    // Orb's own tools already attach a fresh screenshot to the action result; only request another when change is unknown.
    return uiChanged === false ? 'screenshot' : 'attached'
  }
  // UIA-native action: if the post-state is readable and enough to decide, never pay for pixels.
  if (uiChanged === true && hasUia && uiaActionable) return 'none'
  if (hasUia && uiaActionable) return 'uia'
  return 'ocr-local'
}
export function estimateObservationCost(mode) {
  // Rough relative cost, for policy tests/reporting only — not measured token numbers.
  return { none: 0, uia: 1, attached: 3, 'ocr-local': 2, screenshot: 5 }[mode] ?? 5
}
