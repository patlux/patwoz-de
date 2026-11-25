/**
 * Geometry of the mobile tab bar's drag controller (see GlassTabBar).
 *
 * The bar is a horizontal scroller twice as wide as its viewport. The tab
 * links stick to the left edge, the drop sits in the middle of the track,
 * so the drop moves with the content, that is with the finger. To put the
 * drop under a tab whose centre is `centre` px from the scroller's left
 * edge, the track has to be scrolled by `viewportWidth - centre`.
 */

export type TabSlot = { left: number; width: number }

/** Scroll offset that places the drop under `slot`. */
export function dropOffset(viewportWidth: number, slot: TabSlot): number {
  return viewportWidth - (slot.left + slot.width / 2)
}

/** Index of the slot whose drop offset is closest to `scrollLeft`. */
export function nearestSlot(
  viewportWidth: number,
  slots: readonly TabSlot[],
  scrollLeft: number,
): number {
  let best = -1
  let bestDistance = Number.POSITIVE_INFINITY
  slots.forEach((slot, index) => {
    const distance = Math.abs(dropOffset(viewportWidth, slot) - scrollLeft)
    if (distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  })
  return best
}
