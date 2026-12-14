/** The wall clock for event handlers (order stamps, saved-index ids). Render code never reads it. */
export const nowMs = (): number => Date.now()
