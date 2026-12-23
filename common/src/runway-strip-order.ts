/**
 * DEP RWY bay ordering.
 *
 * Canonical top → bottom is newestTop / “first at bottom, new on top”:
 * 1. Status rank among L/U traffic: LINEUP above CFTO (clearedForTakeoff / DEPA)
 *    — CFTO is further ahead in the sequence, so it sits closer to the bottom.
 *    Status overrides appearance (later CFTO still below earlier LINEUP).
 * 2. Same status: sticky bay appearance (lower position = newer / toward top)
 * 3. Non–L/U (e.g. ARR): appearance position only (no forced rank vs L/U)
 *
 * newestBottom reverses this display so first / CFTO sit at the top.
 */

export type RunwayOrderStrip = {
    callsign: string
    position: number
    groundstate?: string
    clearedForTakeoff?: boolean
}

/** Sections that host LINEUP / CFTO (DEPA) departure flow. */
export function isRunwayOrderSectionId(sectionId: string): boolean {
    if (sectionId === 'runway' || sectionId === 'arr_runway' || sectionId === 'dep_runway') {
        return true
    }
    if (sectionId === 'rwy' || sectionId.endsWith('_rwy')) return true
    // ESSA dynamic physical pairs: runway_01L_19R
    if (sectionId.startsWith('runway_')) return true
    return false
}

/**
 * L/U-related rank for newestTop display (ascending = top first):
 * 0 = LINEUP, 1 = CFTO, null = not L/U traffic
 * (arrivals / other groundstates keep sticky position only).
 * CFTO is further ahead, so it sorts after LINEUP (toward the bottom).
 */
export function runwayLuRank(strip: {
    clearedForTakeoff?: boolean
    groundstate?: string
}): number | null {
    const gs = (strip.groundstate || '').toUpperCase()
    if (strip.clearedForTakeoff || gs === 'DEPA') return 1
    if (gs === 'LINEUP') return 0
    return null
}

/**
 * Compare two strips for runway bay display order (ascending = top first).
 */
export function compareRunwayLuOrder(a: RunwayOrderStrip, b: RunwayOrderStrip): number {
    const ra = runwayLuRank(a)
    const rb = runwayLuRank(b)
    if (ra != null && rb != null && ra !== rb) return ra - rb
    if (a.position !== b.position) return a.position - b.position
    return a.callsign.localeCompare(b.callsign)
}

export function sortRunwayLuOrder<T extends RunwayOrderStrip>(list: T[]): T[] {
    return [...list].sort(compareRunwayLuOrder)
}
