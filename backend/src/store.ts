import type { EfsLayout, FlightStrip, Section, Bay, Gap, DeletedStripInfo, PaperInfoKind } from "@vatefs/common"
import { determineSectionForFlight } from "./config.js"
import { GAP_BUFFER, gapKey } from "@vatefs/common"
import { staticConfig } from "./config.js"
import type { EfsStaticConfig } from "./config-types.js"
import { flightStore } from "./flightStore.js"
import type { ProcessMessageResult } from "./flightStore.js"
import {
    mockPluginMessages,
    mockBackendStateUpdates,
    MOCK_MYSELF_CALLSIGN,
    type BackendStateUpdate,
} from "./mockPluginMessages.js"
import type { PluginMessage } from "./types.js"
import { isPluginMessage } from "./types.js"
import { buildTrashMeta, pruneTrashMap, type TrashMeta } from "./trash-meta.js"
import {
    getVisibleLayout,
    IDLE_BAY_ID,
    isMultiAirportConfig,
    resolveBayForAirport,
    prefixedSectionId,
    isAnonymousSpecialStripId,
    anonymousSpecialStripKind,
    getRelevantActiveAirports,
    parseStripAirportId,
    stripIdForAirport,
    withAirportScope,
} from "./multi-airport.js"
import {
    filterEssaLayout,
    isEssaRolesConfig,
    collectEssaRunwayPairs,
    applyEssaRunwayPairLayout,
    syncEssaRunwaySectionToBay,
    essaRunwayPairsFingerprint,
    activeOnlineTwrRoles,
    activeOnlineGndRoles,
    remapStripsForEssaGndOnly,
    remapBayIdsToLayout,
    familiesFromRoles,
    type EssaPositionRole,
} from "./essa-roles.js"
import {
    essaAorLayoutKey,
    filterEssaRunwayPlacementsForMyAor,
} from "./essa-next-si.js"
import { stripMatchesRemoteKey } from "./iris-efs-order.js"
import {
    applyEsggRoleLayout,
    isEsggRolesConfig,
    syncSectionToBayFromLayout,
} from "./esgg-roles.js"
import {
    applyPaperDualRunwayLayout,
    applyPaperApproachDivider,
    applyPaperCoveringLayout,
    applyPaperOptionalSections,
    applyPaperRoleLayout,
    paperNeedsSecondRunway,
    syncPaperSectionToBayFromLayout,
} from "./paper-roles.js"
import { isPaperRolesConfig } from "./static-config.js"

/**
 * Resolve template variables in section titles.
 * Supported variables:
 *   <arwy>  - active arrival runway(s), e.g. "26" or "01L/01R"
 *   <drwy>  - active departure runway(s), e.g. "19R" or "08/19R"
 *   <rwy1>  - first active runway designator
 *   <rwy2>  - second active runway designator (falls back to the first)
 */
function resolveLayoutTemplates(layout: EfsLayout, config: EfsStaticConfig): EfsLayout {
    // Check if any title contains a template variable (fast path)
    const hasTemplates = layout.bays.some(bay =>
        bay.sections.some(section => section.title.includes('<'))
    )
    if (!hasTemplates) return layout

    // Prefer login ICAO runways (ESPA_APP → ESPA) so sibling ES-active fields
    // with empty RWY selection do not blank the divider title.
    const allArrRunways: string[] = []
    const allDepRunways: string[] = []
    if (config.activeRunways) {
        const primary =
            (config.myCallsign && config.myCallsign.trim().length >= 4
                ? config.myCallsign.trim().slice(0, 4).toUpperCase()
                : undefined) || config.myAirports[0]
        const airports =
            primary && config.activeRunways[primary]
                ? [primary]
                : config.myAirports
        for (const airport of airports) {
            const rwy = config.activeRunways[airport]
            if (rwy) {
                allArrRunways.push(...rwy.arr)
                allDepRunways.push(...rwy.dep)
            }
        }
    }

    // Empty when nothing selected — titles like "RWY <drwy>" become plain "RWY"
    const arrRwyStr = allArrRunways.join('/')
    const depRwyStr = allDepRunways.join('/')
    const runwayOrder: string[] = []
    for (const rwy of [...allDepRunways, ...allArrRunways]) {
        if (rwy && !runwayOrder.includes(rwy)) runwayOrder.push(rwy)
    }
    const rwy1 = runwayOrder[0] || ''
    const rwy2 = runwayOrder[1] || rwy1

    return {
        bays: layout.bays.map(bay => ({
            ...bay,
            sections: bay.sections.map(section => ({
                ...section,
                title: section.title
                    .replace('<arwy>', arrRwyStr)
                    .replace('<drwy>', depRwyStr)
                    .replace('<rwy1>', rwy1)
                    .replace('<rwy2>', rwy2)
                    .replace(/\s+/g, ' ')
                    .trim(),
            }))
        }))
    }
}

const STRIP_COMPARE_FIELDS: Array<keyof FlightStrip> = [
    "id",
    "callsign",
    "rtfCallsign",
    "aircraftType",
    "wakeTurbulence",
    "flightRules",
    "adep",
    "ades",
    "adepName",
    "adesName",
    "route",
    "extractedRoute",
    "sid",
    "rfl",
    "xfl",
    "squawk",
    "clearedAltitude",
    "assignedHeading",
    "assignedSpeed",
    "eobt",
    "eta",
    "atd",
    "ata",
    "stand",
    "standBlocked",
    "runway",
    "remarks",
    "hp",
    "hpScratchCleared",
    "coo",
    "exitCoordPending",
    "exitCoordOutbound",
    "exitCoordRefused",
    "exitCoordPoint",
    "exitCoordAltitude",
    "stripType",
    "bayId",
    "sectionId",
    "position",
    "bottom",
    "canResetSquawk",
    "canEditClearance",
    "direct",
    "clearance",
    "clearanceRead",
    "clearanceReadback",
    "paperClrReadSuppressed",
    "clearedForTakeoff",
    "clearedToLand",
    "airborne",
    "dclStatus",
    "dclMessage",
    "dclRequestHasRemarks",
    "dclRequestAtis",
    "dclClearance",
    "noteText",
    "paperInfoKind",
    "stdMark1",
    "stdMark2",
    "stdMark3",
    "flightCategory",
    "oat",
    "sts",
    "hasMatchingFlight",
    "groundstate",
    // CDM / vIFF — must be compared or TOBT/TSAT/REA-only updates are dropped
    "tobt",
    "tsat",
    "ttot",
    "tobtSetBy",
    "asrt",
    "tsac",
    "ctoc",
    "qnhGiven",
    "qnhRemind",
    "sigState",
    "atisGiven",
    "weatherGiven",
    "cdmSts",
    "cdmInformed",
    "ctot",
    "ctotCancelled",
    "ctotReason",
    // Ownership / transfer — SI and pending handoff must refresh clients
    "isAssumed",
    "ownerSi",
    "ownedByOther",
    "dimmed",
    "transferPending",
    "transferSi",
    "ownerCallsign",
    "ownerFrequency",
    "transferCallsign",
    "transferFrequency",
    "xferFrequency",
    "nextSi",
    "nextSiCallsign",
    // Incoming TopSky ROF
    "rofRequestSi",
    "rofRequestCallsign",
    "rofRequestFrequency",
    "rofFlashUntil",
]

/**
 * Compare two strips for equality
 * Returns true if strips are equal (no change needed)
 */
function stripsEqual(a: FlightStrip, b: FlightStrip): boolean {
    for (const field of STRIP_COMPARE_FIELDS) {
        if (a[field] !== b[field]) {
            return false
        }
    }
    return actionsEqual(a.actions, b.actions)
}

function actionsEqual(a: string[] | undefined, b: string[] | undefined): boolean {
    if (a === b) return true
    if (!a || !b) return false
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false
    }
    return true
}

export interface MoveStripResult {
    strip: FlightStrip
    affectedGaps: Gap[]
    deletedGapKeys: string[]
}

export interface SetGapResult {
    gap: Gap | null  // null if gap was deleted
    deleted: boolean
}

type DeletedStripEntry = {
    strip: FlightStrip
    deletedAt: number
} & TrashMeta

class EfsStore {
    private layout: EfsLayout
    private strips: Map<string, FlightStrip>
    private deletedStrips: Map<string, DeletedStripEntry>  // Soft-deleted (trash recovery)
    private gaps: Map<string, Gap>  // key: bayId:sectionId:index
    /** Session-wide RWY occupied/closed flags (`rwyOccupied:sectionId`, …) — survives clear(). */
    private activeRwyFlags = new Set<string>()

    constructor() {
        this.layout = { bays: [] }
        this.strips = new Map()
        this.deletedStrips = new Map()
        this.gaps = new Map()
    }

    private resolveTrashMeta(metaOrCode?: TrashMeta | string): TrashMeta {
        if (metaOrCode && typeof metaOrCode === 'object') return metaOrCode
        return buildTrashMeta(typeof metaOrCode === 'string' ? metaOrCode : undefined)
    }

    private stashDeletedStrip(strip: FlightStrip, metaOrCode?: TrashMeta | string) {
        const meta = this.resolveTrashMeta(metaOrCode)
        this.deletedStrips.set(strip.id, {
            strip: { ...strip },
            deletedAt: Date.now(),
            ...meta,
        })
        pruneTrashMap(this.deletedStrips)
    }

    /**
     * Soft-delete active strips for a callsign into trash (e.g. Auto PARK → delete_parked).
     * Returns the strip ids removed.
     * In multiAirport, pass stripId to trash only that instance (avoid wiping siblings).
     */
    softDeleteCallsignToTrash(
        callsign: string,
        metaOrCode?: TrashMeta | string,
        stripId?: string,
    ): string[] {
        // Empty callsign would match every local note/vehicle strip — never mass-delete those
        if (!callsign) return []
        const matches = [...this.strips.values()].filter(
            (s) =>
                s.callsign === callsign &&
                s.stripType !== 'note' &&
                s.stripType !== 'vehicle' &&
                (!stripId || s.id === stripId),
        )
        const ids: string[] = []
        for (const strip of matches) {
            this.stashDeletedStrip(strip, metaOrCode)
            this.strips.delete(strip.id)
            flightStore.removeStripAssignment(strip.id)
            ids.push(strip.id)
        }
        return ids
    }

    /**
     * Initialize store, optionally with mock traffic.
     * Built-in traffic arrays are empty — pass `traffic` from `--mock-file` / VATEFS_MOCK_FILE.
     */
    loadMockData(
        useMocks: boolean = false,
        traffic?: {
            messages?: PluginMessage[]
            backendStateUpdates?: BackendStateUpdate[]
        },
    ) {
        // Load layout from static config
        this.layout = JSON.parse(JSON.stringify(staticConfig.layout))

        // Clear existing data
        this.strips.clear()
        this.deletedStrips.clear()
        this.gaps.clear()
        flightStore.clear()

        if (useMocks) {
            const messages = traffic?.messages?.length
                ? traffic.messages
                : mockPluginMessages
            const updates = traffic?.backendStateUpdates?.length
                ? traffic.backendStateUpdates
                : mockBackendStateUpdates

            // Process mock plugin messages through the flight store.
            // Remap MOCK_MYSELF_CALLSIGN → actual myCallsign so --callsign still leaves strips editable.
            const myCs = (staticConfig.myCallsign || MOCK_MYSELF_CALLSIGN).toUpperCase()
            for (const raw of messages) {
                let message = raw
                if (
                    (raw.type === "controllerAssignedDataUpdate" ||
                        raw.type === "radarTargetPositionUpdate") &&
                    raw.controller &&
                    raw.controller.toUpperCase() === MOCK_MYSELF_CALLSIGN
                ) {
                    message = { ...raw, controller: myCs }
                }
                const result = flightStore.processMessage(message)
                if (result.strip) {
                    this.strips.set(result.strip.id, result.strip)
                }
                // Regenerate shifted strips so their positions stay in sync
                if (result.shiftedCallsigns) {
                    for (const callsign of result.shiftedCallsigns) {
                        const shifted = flightStore.regenerateStrip(callsign)
                        if (shifted) {
                            this.strips.set(shifted.id, shifted)
                        }
                    }
                }
            }

            // Apply backend state updates (clearedToLand, airborne, mock TSAT)
            for (const update of updates) {
                const result = flightStore.setBackendFlags(update.callsign, {
                    clearedToLand: update.clearedToLand,
                    airborne: update.airborne
                })
                if (update.tsat) {
                    const flight = flightStore.getFlight(update.callsign)
                    if (flight) flight.tsat = update.tsat
                }
                if (result.strip) {
                    this.strips.set(result.strip.id, result.strip)
                }
            }

            console.log(
                `Store loaded with mock data: ${this.strips.size} strips, ${this.layout.bays.length} bays` +
                    (messages.length ? ` (${messages.length} plugin msgs)` : " (no traffic file)"),
            )
        } else {
            console.log(`Store initialized: ${this.layout.bays.length} bays (no mock data)`)
        }
    }

    /**
     * Process a plugin message and return any resulting strip changes
     */
    processPluginMessage(message: PluginMessage): {
        strip?: FlightStrip
        strips?: FlightStrip[]
        deleteStripId?: string
        deletedStripIds?: string[]
        isNew?: boolean
        sectionChanged?: boolean
        previousSection?: { bayId: string; sectionId: string }
        softDeleted?: boolean
        restored?: boolean
        shiftedStrips?: FlightStrip[]
        shiftedGaps?: Gap[]
        deletedGapKeys?: string[]
        setScratchValue?: string
        clearHs?: boolean
        clearScratchpadCallsign?: string
        clearScratchpadDelayMs?: number
        refreshCallsigns?: string[]
        transferSound?: ProcessMessageResult['transferSound']
        efsRofSound?: boolean
        multiUpdates?: ProcessMessageResult['multiUpdates']
        cleanReprint?: boolean
        unsetEfsGoAround?: boolean
        unsetClearedToLand?: boolean
        autoAssumeCallsigns?: string[]
    } {
        const result = flightStore.processMessage(message)
        const transferSound = result.transferSound
        const efsRofSound = result.efsRofSound
        const scratchClear = {
            clearScratchpadCallsign: result.clearScratchpadCallsign,
            clearScratchpadDelayMs: result.clearScratchpadDelayMs,
        }
        const refreshCallsigns = result.refreshCallsigns
        const goaReprint = {
            cleanReprint: result.cleanReprint,
            unsetEfsGoAround: result.unsetEfsGoAround,
            unsetClearedToLand: result.unsetClearedToLand,
        }
        const autoAssumeSpread = result.autoAssumeCallsigns?.length
            ? { autoAssumeCallsigns: result.autoAssumeCallsigns }
            : {}
        const efsRofSpread = efsRofSound ? { efsRofSound: true as const } : {}

        // Multi-airport: apply each update
        if (result.multiUpdates && result.multiUpdates.length > 0) {
            const strips: FlightStrip[] = []
            const deletedStripIds: string[] = []
            let shiftedStrips: FlightStrip[] | undefined
            let shiftedGaps: Gap[] | undefined
            let deletedGapKeys: string[] | undefined

            for (const update of result.multiUpdates) {
                if (update.deleteStripId) {
                    const existing = this.strips.get(update.deleteStripId)
                    if (existing && update.softDeleted) {
                        const flight = flightStore.getFlight(existing.callsign)
                        this.stashDeletedStrip(existing, flight?.lastDeleteRule)
                    } else if (existing && !update.softDeleted) {
                        // Hard delete of an active strip — drop trash entry for this id
                        this.deletedStrips.delete(update.deleteStripId)
                    }
                    // softDeleted with no active strip: leave trash alone (park ARR snapshot)
                    this.strips.delete(update.deleteStripId)
                    if (existing) deletedStripIds.push(update.deleteStripId)
                    continue
                }
                if (!update.strip) continue

                // Apply the strip first so it leaves the old section, then recompute
                // old-section positions. Recomputing first would still see the mover in
                // the old section and overwrite flightStore back to the previous sectionId
                // (runway↔taxi flicker on short final).
                const allowPos =
                    !!(update.isNew || update.sectionChanged || update.allowPositionChange)
                const applied = this.applyStripUpdate(
                    update.strip,
                    allowPos ? { allowPositionChange: true } : undefined
                )
                strips.push(applied)

                if (update.sectionChanged && update.previousSection) {
                    this.recomputePositions(
                        update.previousSection.bayId,
                        update.previousSection.sectionId,
                        false
                    )
                }

                if (allowPos && update.shiftedCallsigns && update.shiftedCallsigns.length > 0) {
                    if (!shiftedStrips) shiftedStrips = []
                    for (const sid of update.shiftedCallsigns) {
                        const regeneratedStrip = flightStore.regenerateStrip(sid)
                        if (regeneratedStrip) {
                            shiftedStrips.push(
                                this.applyStripUpdate(regeneratedStrip, { allowPositionChange: true })
                            )
                        }
                    }
                    const gapResult = this.shiftGapsDown(applied.bayId, applied.sectionId)
                    shiftedGaps = [...(shiftedGaps ?? []), ...gapResult.shiftedGaps]
                    deletedGapKeys = [...(deletedGapKeys ?? []), ...gapResult.deletedGapKeys]
                }
            }

            return {
                strip: strips[0],
                strips: strips.length ? strips : undefined,
                deletedStripIds: deletedStripIds.length ? deletedStripIds : undefined,
                deleteStripId: deletedStripIds[0],
                softDeleted: deletedStripIds.length > 0,
                shiftedStrips,
                shiftedGaps: shiftedGaps && shiftedGaps.length > 0 ? shiftedGaps : undefined,
                deletedGapKeys: deletedGapKeys && deletedGapKeys.length > 0 ? deletedGapKeys : undefined,
                setScratchValue: result.setScratchValue,
                clearHs: result.clearHs,
                ...scratchClear,
                ...goaReprint,
                ...autoAssumeSpread,
                ...efsRofSpread,
                ...(refreshCallsigns?.length ? { refreshCallsigns } : {}),
                transferSound,
                multiUpdates: result.multiUpdates
            }
        }

        // Batch strip updates (CDM local file poll) — not already handled via multiUpdates
        if (result.strips && result.strips.length > 0 && !result.strip) {
            const changed: FlightStrip[] = []
            for (const strip of result.strips) {
                const existing = this.strips.get(strip.id)
                if (!existing || !stripsEqual(existing, strip)) {
                    this.strips.set(strip.id, strip)
                    changed.push(strip)
                }
            }
            return changed.length > 0
                ? { strips: changed, transferSound, ...scratchClear, ...autoAssumeSpread, ...efsRofSpread }
                : { transferSound, ...scratchClear, ...autoAssumeSpread, ...efsRofSpread }
        }

        if (result.deleteStripId && !result.softDeleted) {
            this.strips.delete(result.deleteStripId)
            this.deletedStrips.delete(result.deleteStripId)
            return { deleteStripId: result.deleteStripId, transferSound, ...scratchClear, ...efsRofSpread }
        }

        if (result.deletedStripIds && result.deletedStripIds.length > 0 && !result.softDeleted) {
            for (const id of result.deletedStripIds) {
                this.strips.delete(id)
                this.deletedStrips.delete(id)
            }
            return {
                deletedStripIds: result.deletedStripIds,
                deleteStripId: result.deletedStripIds[0],
                transferSound,
                ...scratchClear,
                ...efsRofSpread,
            }
        }

        // Handle soft-delete: move strip to deletedStrips map (trash)
        if (result.softDeleted) {
            const reason = result.flight?.lastDeleteRule
            const ids =
                result.deletedStripIds ??
                (result.deleteStripId ? [result.deleteStripId] : [])
            // Prefer explicit ids; else match by callsign (single-airport)
            if (ids.length > 0) {
                for (const stripId of ids) {
                    const existingStrip = this.strips.get(stripId)
                    if (existingStrip) this.stashDeletedStrip(existingStrip, reason)
                    this.strips.delete(stripId)
                }
                return {
                    deletedStripIds: ids,
                    deleteStripId: ids[0],
                    softDeleted: true,
                    transferSound,
                    ...scratchClear,
                    ...goaReprint,
                    ...efsRofSpread,
                }
            }
            if (result.flight) {
                const callsign = result.flight.callsign
                const matches = [...this.strips.values()].filter((s) => s.callsign === callsign)
                for (const existingStrip of matches) {
                    this.stashDeletedStrip(existingStrip, reason)
                    this.strips.delete(existingStrip.id)
                }
                if (matches.length > 0) {
                    return {
                        deletedStripIds: matches.map((s) => s.id),
                        deleteStripId: matches[0]!.id,
                        softDeleted: true,
                        transferSound,
                        ...scratchClear,
                        ...goaReprint,
                        ...efsRofSpread,
                    }
                }
            }
            return { softDeleted: true, transferSound, ...scratchClear, ...goaReprint, ...efsRofSpread }
        }

        // Handle restore: move strip back from deletedStrips
        if (result.restored && result.strip) {
            this.deletedStrips.delete(result.strip.id)
        }

        if (result.strip) {
            const existingStrip = this.strips.get(result.strip.id)
            const isNew = !existingStrip

            // Check if anything actually changed
            const stripChanged = isNew || !stripsEqual(existingStrip, result.strip)

            // If nothing changed and no section change, skip the update
            // (still forward scratch clears / EFS ROF target refresh)
            if (!stripChanged && !result.sectionChanged && !result.restored) {
                if (
                    transferSound ||
                    efsRofSound ||
                    scratchClear.clearScratchpadCallsign ||
                    refreshCallsigns?.length ||
                    result.autoAssumeCallsigns?.length ||
                    result.setScratchValue !== undefined
                ) {
                    return {
                        transferSound,
                        setScratchValue: result.setScratchValue,
                        ...scratchClear,
                        ...autoAssumeSpread,
                        ...efsRofSpread,
                        ...(refreshCallsigns?.length ? { refreshCallsigns } : {}),
                    }
                }
                return {}
            }

            // Log which fields changed for non-trivial updates (helps trace misbehavior to code)
            if (!isNew && !result.sectionChanged && !result.restored && stripChanged && existingStrip) {
                const changed: string[] = STRIP_COMPARE_FIELDS.filter(f => existingStrip[f] !== result.strip![f])
                if (!actionsEqual(existingStrip.actions, result.strip.actions)) changed.push('actions')
                if (changed.length > 0) console.log(`Strip ${result.strip.callsign} fields: ${changed.join(', ')}`)
            }

            // Same-slot GS/field updates pin appearance order; new/moved strips
            // (and APP-transfer sticky-top bumps) may change position
            const allowPos =
                !!(isNew || result.sectionChanged || result.allowPositionChange)
            // Move strip into the new section first, then recompute the old section.
            // Doing recompute first still includes this strip under previousSection and
            // setStripAssignment would undo the flightStore section change (short-final
            // runway↔taxi oscillation).
            const appliedStrip = this.applyStripUpdate(
                result.strip,
                allowPos ? { allowPositionChange: true } : undefined
            )

            if (result.sectionChanged && result.previousSection) {
                this.recomputePositions(
                    result.previousSection.bayId,
                    result.previousSection.sectionId,
                    false
                )
            }

            // Handle shifted strips and gaps (from add-from-top / sticky-top bump)
            let shiftedStrips: FlightStrip[] | undefined
            let shiftedGaps: Gap[] | undefined
            let deletedGapKeys: string[] | undefined
            if (allowPos && result.shiftedCallsigns && result.shiftedCallsigns.length > 0) {
                shiftedStrips = []
                for (const callsign of result.shiftedCallsigns) {
                    const regeneratedStrip = flightStore.regenerateStrip(callsign)
                    if (regeneratedStrip) {
                        shiftedStrips.push(
                            this.applyStripUpdate(regeneratedStrip, { allowPositionChange: true })
                        )
                    }
                }

                // Also shift gaps in the section
                const gapResult = this.shiftGapsDown(appliedStrip.bayId, appliedStrip.sectionId)
                shiftedGaps = gapResult.shiftedGaps
                deletedGapKeys = gapResult.deletedGapKeys
            }

            return {
                strip: appliedStrip,
                isNew,
                sectionChanged: result.sectionChanged,
                previousSection: result.previousSection,
                restored: result.restored,
                shiftedStrips,
                shiftedGaps: shiftedGaps && shiftedGaps.length > 0 ? shiftedGaps : undefined,
                deletedGapKeys: deletedGapKeys && deletedGapKeys.length > 0 ? deletedGapKeys : undefined,
                setScratchValue: result.setScratchValue,
                clearHs: result.clearHs,
                ...scratchClear,
                ...goaReprint,
                ...autoAssumeSpread,
                ...efsRofSpread,
                ...(refreshCallsigns?.length ? { refreshCallsigns } : {}),
                transferSound
            }
        }

        if (
            transferSound ||
            efsRofSound ||
            scratchClear.clearScratchpadCallsign ||
            result.clearHs ||
            refreshCallsigns?.length ||
            result.autoAssumeCallsigns?.length ||
            result.setScratchValue !== undefined
        ) {
            return {
                transferSound,
                clearHs: result.clearHs,
                setScratchValue: result.setScratchValue,
                ...scratchClear,
                ...autoAssumeSpread,
                ...efsRofSpread,
                ...(refreshCallsigns?.length ? { refreshCallsigns } : {}),
            }
        }
        return {}
    }

    /**
     * Check if data is a plugin message and process it
     */
    tryProcessPluginMessage(data: unknown): ReturnType<typeof this.processPluginMessage> | null {
        if (isPluginMessage(data)) {
            return this.processPluginMessage(data)
        }
        return null
    }

    // Get layout (for sending to clients), with section title templates resolved
    getLayout(): EfsLayout {
        // ESSA / ESGG role modes: always use config bay structure so role remaps
        // cannot resurrect a stale combined bay from the store cache.
        const base = isMultiAirportConfig(staticConfig)
            ? getVisibleLayout(staticConfig)
            : isEssaRolesConfig(staticConfig) || isEsggRolesConfig(staticConfig)
              ? staticConfig.layout
              : this.layout

        // Heights keyed by section id (sections may move between bays in ESGG remap)
        const heightBySectionId = new Map<string, number | undefined>()
        for (const storeBay of this.layout.bays) {
            for (const s of storeBay.sections) {
                if (s.height !== undefined) heightBySectionId.set(s.id, s.height)
            }
        }

        // Prefer store layout for section heights, but drop idle bay
        let withHeights: EfsLayout = {
            bays: base.bays.map(bay => {
                const storeBay = this.layout.bays.find(b => b.id === bay.id)
                return {
                    ...bay,
                    title: bay.title ?? storeBay?.title,
                    airport: bay.airport ?? storeBay?.airport,
                    sections: bay.sections.map(section => {
                        const h = heightBySectionId.get(section.id)
                        const storeSection = storeBay?.sections.find(s => s.id === section.id)
                        if (h !== undefined) return { ...section, height: h }
                        return storeSection ? { ...section, height: storeSection.height } : section
                    })
                }
            }).filter(b => b.id !== IDLE_BAY_ID)
        }

        if (isEssaRolesConfig(staticConfig)) {
            const onlineCallsigns = staticConfig.onlineControllers
                ? [...staticConfig.onlineControllers.keys()]
                : []
            const activeTwr = activeOnlineTwrRoles(onlineCallsigns)
            const activeGnd = activeOnlineGndRoles(onlineCallsigns)
            const essaRoles = (staticConfig.essaRoles ?? []) as EssaPositionRole[]
            withHeights = filterEssaLayout(
                withHeights,
                essaRoles,
                staticConfig.sectionVisibleFor,
                activeTwr,
                activeGnd
            )
            // RUNWAY headers are TWR-only (covering AOR). GND/CD must not get them.
            if (familiesFromRoles(essaRoles).has("TWR")) {
                const placements = filterEssaRunwayPlacementsForMyAor(
                    collectEssaRunwayPairs(
                        staticConfig.activeRunways,
                        staticConfig.myAirports,
                        staticConfig.essaAssignedRunways
                    )
                )
                const { layout: rwyLayout, sectionToBay: rwySectionToBay } =
                    applyEssaRunwayPairLayout(withHeights, placements)
                withHeights = rwyLayout
                syncEssaRunwaySectionToBay(staticConfig.sectionToBay, rwySectionToBay)
                staticConfig.essaRunwayLayoutFingerprint =
                    `${essaRunwayPairsFingerprint(placements)}#${essaAorLayoutKey()}`
            } else {
                syncEssaRunwaySectionToBay(staticConfig.sectionToBay, new Map())
                staticConfig.essaRunwayLayoutFingerprint = `none#${essaAorLayoutKey()}`
            }
        }

        if (isEsggRolesConfig(staticConfig)) {
            // Staffed roles (not covering): KLARERING bay5 only when GND/CD open
            syncSectionToBayFromLayout(staticConfig.sectionToBay, staticConfig.layout)
            withHeights = applyEsggRoleLayout(
                withHeights,
                staticConfig.esggLayoutRoles ?? staticConfig.esggRoles ?? [],
            )
            syncSectionToBayFromLayout(staticConfig.sectionToBay, withHeights)
        }

        if (isPaperRolesConfig(staticConfig)) {
            const dual = paperNeedsSecondRunway(
                staticConfig.activeRunways,
                staticConfig.myAirports,
            )
            withHeights = applyPaperDualRunwayLayout(withHeights, dual)
            if (dual) {
                // runway_b is created at runtime — keep a matching drag rule
                const has = staticConfig.moveRules.some((r) => r.toSectionId === "runway_b")
                if (!has) {
                    staticConfig.moveRules.push(
                        {
                            id: "to_runway_b_dep",
                            toSectionId: "runway_b",
                            direction: "departure",
                            command: { type: "setGroundstate", value: "LINEUP" },
                            priority: 50,
                        },
                        {
                            id: "to_runway_b_local",
                            toSectionId: "runway_b",
                            direction: "local",
                            command: { type: "setGroundstate", value: "LINEUP" },
                            priority: 50,
                        },
                    )
                }
            }
            withHeights = applyPaperRoleLayout(
                withHeights,
                staticConfig.paperLayoutRoles ?? staticConfig.paperRoles ?? [],
            )
            // Covering T / T+P without AD → 4-bay approach board
            withHeights = applyPaperCoveringLayout(
                withHeights,
                staticConfig.paperRoles ?? [],
            )
            // Covering exclusively P: APPROACH divider in middle bay
            withHeights = applyPaperApproachDivider(
                withHeights,
                staticConfig.paperRoles ?? [],
            )
            // Optional dividers (PUSHBACK) from bottom-bar add/remove (AD only)
            withHeights = applyPaperOptionalSections(
                withHeights,
                staticConfig.paperOpenSectionIds,
                staticConfig.paperRoles ?? [],
            )
            syncPaperSectionToBayFromLayout(staticConfig.sectionToBay, withHeights)
        }

        return resolveLayoutTemplates(withHeights, staticConfig)
    }

    // Get all strips as array
    getAllStrips(): FlightStrip[] {
        const strips = Array.from(this.strips.values())
        if (isEssaRolesConfig(staticConfig)) {
            const remapped = remapStripsForEssaGndOnly(
                strips,
                staticConfig.essaRoles ?? [],
                staticConfig.sectionToBay
            )
            // Align bayIds after CD ALL+TSAT column merge (max 4 columns)
            return remapBayIdsToLayout(remapped, this.getLayout())
        }
        if (isEsggRolesConfig(staticConfig) || isPaperRolesConfig(staticConfig)) {
            return remapBayIdsToLayout(strips, this.getLayout())
        }
        return strips
    }

    // Get all gaps as array
    getAllGaps(): Gap[] {
        const gaps = Array.from(this.gaps.values())
        if (isEssaRolesConfig(staticConfig) || isEsggRolesConfig(staticConfig)) {
            return remapBayIdsToLayout(gaps, this.getLayout())
        }
        return gaps
    }

    getActiveRwyFlags(): string[] {
        return [...this.activeRwyFlags]
    }

    /**
     * Set or clear a RWY occupied/closed flag.
     * `flagId` format: `rwyOccupied:runway_08_26` or `rwyClosed:…`
     */
    setRwyFlag(flagId: string, active: boolean): { flagId: string; active: boolean; changed: boolean } {
        const id = (flagId || "").trim()
        if (!id || !id.includes(":")) {
            return { flagId: id, active: false, changed: false }
        }
        const has = this.activeRwyFlags.has(id)
        if (active === has) return { flagId: id, active, changed: false }
        if (active) this.activeRwyFlags.add(id)
        else this.activeRwyFlags.delete(id)
        return { flagId: id, active, changed: true }
    }

    // Get a single strip
    getStrip(stripId: string): FlightStrip | undefined {
        return this.strips.get(stripId)
    }

    /**
     * Write a regenerated strip into the bay store.
     * Same bay/section/zone: keep appearance `position` so groundstate updates
     * (e.g. TAXIWAY ARR ARR→TXIN/TAXI) do not reshuffle when flightStore
     * assignments are stale — same sticky sync as taxi DEP manual moves.
     * Pass allowPositionChange for add-from-top neighbor shifts.
     */
    updateStripFromFlight(
        strip: FlightStrip,
        opts?: { allowPositionChange?: boolean }
    ): FlightStrip {
        return this.applyStripUpdate(strip, opts)
    }

    /**
     * Apply strip to store; pin position on same-slot updates unless allowed to change.
     */
    private applyStripUpdate(
        strip: FlightStrip,
        opts?: { allowPositionChange?: boolean }
    ): FlightStrip {
        const existing = this.strips.get(strip.id)
        const sameSlot = !!(
            existing &&
            existing.bayId === strip.bayId &&
            existing.sectionId === strip.sectionId &&
            !!existing.bottom === !!strip.bottom
        )

        let next = strip
        if (sameSlot && existing && !opts?.allowPositionChange && existing.position !== strip.position) {
            next = { ...strip, position: existing.position }
            // Keep flightStore in sync — regenerateStrip otherwise restores stale order
            flightStore.setStripAssignment(next.id, {
                bayId: next.bayId,
                sectionId: next.sectionId,
                position: next.position,
                bottom: next.bottom,
            })
        }
        // Cock/klack only applies in-place — clear on section/bay/zone relocate (automove).
        // Same-slot regenerations keep the existing offset.
        if (!sameSlot) {
            if (next.klack) next = { ...next, klack: undefined }
        } else if (existing?.klack && next.klack === undefined) {
            next = { ...next, klack: existing.klack }
        }
        // Preserve SAAB highlight across regenerations unless the update sets it
        if (existing?.highlight && next.highlight === undefined) {
            next = { ...next, highlight: existing.highlight }
        }
        this.strips.set(next.id, next)
        return next
    }

    /** Paper sideways offset (synced). Pass null/undefined to clear. */
    setStripKlack(stripId: string, klack: 'left' | 'right' | null | undefined): FlightStrip | undefined {
        const existing = this.strips.get(stripId)
        if (!existing) return undefined
        const next: FlightStrip =
            klack === 'left' || klack === 'right'
                ? { ...existing, klack }
                : { ...existing, klack: undefined }
        this.strips.set(stripId, next)
        return next
    }

    /** SAAB highlight. `global` is broadcast; `local` stays on this backend for all WS clients. */
    setStripHighlight(
        stripId: string,
        highlight: 'local' | 'global' | null | undefined,
    ): FlightStrip | undefined {
        const existing = this.strips.get(stripId)
        if (!existing) return undefined
        const next: FlightStrip =
            highlight === 'local' || highlight === 'global'
                ? { ...existing, highlight }
                : { ...existing, highlight: undefined }
        this.strips.set(stripId, next)
        return next
    }

    // Get strips for a specific section and zone
    getStripsForSection(bayId: string, sectionId: string, bottom: boolean): FlightStrip[] {
        const result: FlightStrip[] = []
        this.strips.forEach(strip => {
            if (strip.bayId === bayId && strip.sectionId === sectionId && strip.bottom === bottom) {
                result.push(strip)
            }
        })
        return result.sort((a, b) => a.position - b.position)
    }

    // Get gaps for a specific section
    getGapsForSection(bayId: string, sectionId: string): Gap[] {
        const result: Gap[] = []
        this.gaps.forEach(gap => {
            if (gap.bayId === bayId && gap.sectionId === sectionId) {
                result.push(gap)
            }
        })
        return result.sort((a, b) => a.index - b.index)
    }

    // Find a bay by ID
    private findBay(bayId: string): Bay | undefined {
        return this.layout.bays.find(b => b.id === bayId)
    }

    // Find a section by bay and section ID
    private findSection(bayId: string, sectionId: string): Section | undefined {
        const bay = this.findBay(bayId)
        return bay?.sections.find(s => s.id === sectionId)
    }

    // Move a strip to a section (top or bottom)
    moveStrip(
        stripId: string,
        targetBayId: string,
        targetSectionId: string,
        position?: number,
        isBottom: boolean = false,
        opts?: { fromSync?: boolean },
    ): MoveStripResult | null {
        const strip = this.strips.get(stripId)
        if (!strip) return null

        // Other-assumed strips stay where rules placed them (notes/vehicles have no owner).
        // Ownership = ES tracking callsign and/or SI (live flight + strip).
        // Paper FPB (look paper/std): drag always allowed — physical strips move freely.
        // Peer vatefs-sync placement updates bypass ownership (shared bay view).
        if (!opts?.fromSync) {
            const paperBoard =
                staticConfig.look === "paper" || staticConfig.look === "std"
            if (!paperBoard) {
                const flight = flightStore.getFlight(strip.callsign)
                const liveOwner = flight?.controller?.trim()
                const liveSi = flight?.controllerId?.trim()
                const myCs = staticConfig.myCallsign?.trim()
                const mySi = staticConfig.myPositionId?.trim()
                const ownerCs = (strip.ownerCallsign || liveOwner || "").trim()
                const trackedByMe =
                    (!!myCs &&
                        !!liveOwner &&
                        liveOwner.toUpperCase() === myCs.toUpperCase()) ||
                    (!!mySi &&
                        !!liveSi &&
                        liveSi.toUpperCase() === mySi.toUpperCase()) ||
                    !!strip.isAssumed
                const liveOwnedByOther =
                    !trackedByMe &&
                    (!!liveOwner || !!liveSi || !!strip.ownedByOther || !!ownerCs)
                if (
                    liveOwnedByOther &&
                    strip.stripType !== "note" &&
                    strip.stripType !== "vehicle"
                ) {
                    console.log(
                        `[MOVE] rejected ${strip.callsign || stripId}: owned by ${ownerCs || liveOwner || liveSi || "other"}`,
                    )
                    return null
                }
            }
        }

        // Sync must not park a strip in a bay/section this layout does not have.
        if (opts?.fromSync && !this.findSection(targetBayId, targetSectionId)) {
            console.log(
                `[MOVE] sync skipped ${strip.callsign || stripId}: unknown ${targetBayId}/${targetSectionId}`,
            )
            return null
        }

        const oldBayId = strip.bayId
        const oldSectionId = strip.sectionId
        const oldBottom = strip.bottom
        const oldPosition = strip.position

        const isSameSection = oldBayId === targetBayId && oldSectionId === targetSectionId
        const isSameZone = isSameSection && oldBottom === isBottom

        // Get current strips in target zone (excluding the moving strip if same section)
        const targetStrips = this.getStripsForSection(targetBayId, targetSectionId, isBottom)
            .filter(s => s.id !== stripId)

        // Calculate target position
        const targetPosition = (position !== undefined && position >= 0 && position <= targetStrips.length)
            ? position
            : targetStrips.length

        // Track affected gaps and deleted gap keys
        const affectedGaps: Gap[] = []
        const deletedGapKeys: string[] = []

        // Handle gap adjustments for same-zone moves (top to top only, gaps don't exist for bottom)
        if (isSameZone && !isBottom) {
            const gapResult = this.adjustGapsForMove(targetBayId, targetSectionId, oldPosition, targetPosition)
            affectedGaps.push(...gapResult.affected)
            deletedGapKeys.push(...gapResult.deleted)
        }

        // Update strip metadata
        strip.bayId = targetBayId
        strip.sectionId = targetSectionId
        strip.bottom = isBottom

        // Cock/klack only applies in-place — any real relocate resets flush
        const relocated =
            oldBayId !== targetBayId ||
            oldSectionId !== targetSectionId ||
            oldBottom !== isBottom ||
            oldPosition !== targetPosition
        if (relocated && strip.klack) {
            strip.klack = undefined
        }

        // Insert strip at target position and recompute all positions
        // targetStrips is already sorted and excludes the moving strip
        targetStrips.splice(targetPosition, 0, strip)
        targetStrips.forEach((s, index) => {
            s.position = index
            // Keep flightStore assignments in sync — regenerateStrip otherwise restores stale order
            if (s.id === stripId) {
                flightStore.setStripAssignment(s.id, targetBayId, targetSectionId, index, isBottom)
            } else {
                flightStore.setStripAssignment(s.id, {
                    bayId: targetBayId,
                    sectionId: targetSectionId,
                    position: index,
                    bottom: isBottom,
                })
            }
        })

        // If moved to different section/zone, recompute old section too
        if (!isSameZone) {
            this.recomputePositions(oldBayId, oldSectionId, oldBottom)
        }

        // Cleanup gaps (only for top zone)
        if (!isBottom) {
            const cleanupResult = this.cleanupGaps(targetBayId, targetSectionId)
            deletedGapKeys.push(...cleanupResult)
        }
        if (!isSameSection && !oldBottom) {
            const cleanupResult = this.cleanupGaps(oldBayId, oldSectionId)
            deletedGapKeys.push(...cleanupResult)
        }

        return { strip, affectedGaps, deletedGapKeys }
    }

    // Set a gap at an index - returns the gap or null if deleted
    setGap(bayId: string, sectionId: string, index: number, gapSize: number): SetGapResult {
        const key = gapKey(bayId, sectionId, index)

        if (gapSize >= GAP_BUFFER) {
            const gap: Gap = { bayId, sectionId, index, size: gapSize }
            this.gaps.set(key, gap)
            return { gap, deleted: false }
        } else {
            this.gaps.delete(key)
            return { gap: null, deleted: true }
        }
    }

    // Get a gap
    getGap(bayId: string, sectionId: string, index: number): Gap | undefined {
        return this.gaps.get(gapKey(bayId, sectionId, index))
    }

    // Set section height - returns section and whether it changed
    setSectionHeight(bayId: string, sectionId: string, height: number): { section: Section; changed: boolean } | null {
        const section = this.findSection(bayId, sectionId)
        if (!section) return null

        const newHeight = Math.max(80, Math.round(height))
        const oldHeight = section.height ?? 0
        const changed = Math.abs(newHeight - oldHeight) >= 3 // 3px threshold

        if (changed) {
            section.height = newHeight
            // User resize replaces YAML heightPct (ESMS mid-dividers)
            if (section.heightPct != null) delete section.heightPct
        }

        return { section, changed }
    }

    /**
     * Set where new/auto-moved strips insert (workspace sort-flow).
     * Updates store layout + staticConfig so flightStore.getNewStripPosition sees it.
     */
    setSectionAddFromTop(
        bayId: string,
        sectionId: string,
        addFromTop: boolean,
    ): { section: Section; changed: boolean } | null {
        const section = this.findSection(bayId, sectionId)
        if (!section) return null
        const prev = section.addFromTop ?? true
        const changed = prev !== addFromTop
        if (changed) {
            section.addFromTop = addFromTop
            // flightStore reads staticConfig.layout — keep in sync
            for (const bay of staticConfig.layout.bays) {
                const sec = bay.sections.find((s) => s.id === sectionId)
                if (sec) sec.addFromTop = addFromTop
            }
        }
        return { section, changed }
    }

    // Clear all data (called on refresh/reconnect)
    clear() {
        this.strips.clear()
        // Keep trash across reconnect / AoR clear (like activeRwyFlags) — only prune TTL/cap
        pruneTrashMap(this.deletedStrips)
        this.gaps.clear()
        flightStore.clear()
        // Reload layout from config
        this.layout = JSON.parse(JSON.stringify(staticConfig.layout))
        console.log('Store cleared')
    }

    /**
     * Re-process all flights with current rules (used after config switch).
     * Clears strips/gaps and re-evaluates all flights, keeping flight data intact.
     * Trash is preserved (pruned only) so reconnect/config switch does not wipe recovery.
     * Note / vehicle / other non-flight special strips are restored after reprocess
     * (they have no Flight and would otherwise vanish on every roles refresh).
     */
    reprocessAllFlights() {
        const preservedSpecials: FlightStrip[] = []
        for (const strip of this.strips.values()) {
            if (
                strip.stripType === "note" ||
                strip.stripType === "vehicle" ||
                strip.id.startsWith("note:") ||
                strip.id.startsWith("NOTE:")
            ) {
                preservedSpecials.push({ ...strip })
            }
        }

        this.strips.clear()
        pruneTrashMap(this.deletedStrips)
        this.gaps.clear()
        // Reload layout from new config
        this.layout = JSON.parse(JSON.stringify(staticConfig.layout))

        // Clear assignments so flights re-evaluate
        flightStore.clearAssignments()

        // Re-process all flights through new rules
        const results = flightStore.reprocessAll()
        for (const { strip, softDeleted } of results) {
            if (!softDeleted) {
                this.strips.set(strip.id, strip)
            }
        }

        // Re-insert special strips if their bay/section still exists in the new layout
        for (const strip of preservedSpecials) {
            const bay = this.layout.bays.find((b) => b.id === strip.bayId)
            const sectionOk = !!bay?.sections.some((s) => s.id === strip.sectionId)
            if (!sectionOk) continue
            this.strips.set(strip.id, strip)
        }

        console.log(
            `Reprocessed all flights: ${this.strips.size} strips placed` +
                (preservedSpecials.length
                    ? ` (${preservedSpecials.filter((s) => this.strips.has(s.id)).length}/${preservedSpecials.length} specials kept)`
                    : ""),
        )
    }

    /**
     * Sync layout from staticConfig without clearing strips (multi-airport column changes).
     * Preserves user-resized section heights per bay/section id.
     */
    syncLayoutFromConfig() {
        const heightBySection = new Map<string, number>()
        for (const bay of this.layout.bays) {
            for (const section of bay.sections) {
                if (section.height !== undefined) {
                    heightBySection.set(`${bay.id}:${section.id}`, section.height)
                }
            }
        }

        this.layout = JSON.parse(JSON.stringify(staticConfig.layout))

        for (const bay of this.layout.bays) {
            for (const section of bay.sections) {
                const h = heightBySection.get(`${bay.id}:${section.id}`)
                if (h !== undefined) {
                    section.height = h
                }
            }
        }
    }

    /**
     * Pick a visible bay/section for special strips (notes/vehicles/VFR) when the
     * user did not drop onto a header. Prefer CD/TSAT over hidden APP-only bays
     * (unfiltered YAML put inbound_acc first — strips vanished for CD/GND).
     */
    /** True when sectionId is on the role-filtered client layout. */
    isSectionVisibleOnLayout(sectionId: string): boolean {
        for (const bay of this.getLayout().bays) {
            for (const sec of bay.sections) {
                if (sec.id === sectionId) return true
            }
        }
        return false
    }

    defaultVisibleSpecialPlacement(
        preferSectionIds: string[],
    ): { bayId: string; sectionId: string } | undefined {
        // Role-filtered client layout (not raw YAML — inbound_acc is APP-only)
        const layout = this.getLayout()
        for (const want of preferSectionIds) {
            for (const bay of layout.bays) {
                for (const sec of bay.sections) {
                    if (sec.id === want || sec.id.endsWith(`_${want}`)) {
                        return { bayId: bay.id, sectionId: sec.id }
                    }
                }
            }
        }
        for (const bay of layout.bays) {
            for (const section of bay.sections) {
                if (!/runway/i.test(section.id)) {
                    return { bayId: bay.id, sectionId: section.id }
                }
            }
        }
        const bay = layout.bays[0]
        const section = bay?.sections[0]
        if (!bay || !section) return undefined
        return { bayId: bay.id, sectionId: section.id }
    }

    /**
     * Create a note strip (no associated flight, just text).
     * Optional paperInfoKind for paper-look blank / HINDER / Bogsering / etc.
     * Returns the created strip.
     */
    createNoteStrip(
        targetBayId?: string,
        targetSectionId?: string,
        position?: number,
        isBottom?: boolean,
        airport?: string,
        paperInfoKind?: PaperInfoKind,
    ): FlightStrip | undefined {
        // Uppercase so the id matches VatIRIS stripKey (server uppercases every key).
        const stripId = `note:${crypto.randomUUID()}`.toUpperCase()
        const icao = airport?.toUpperCase()

        // Determine bay/section
        let bayId: string
        let sectionId: string
        let pos: number

        // RTC: NOTE → top of ARR in the selected airport column
        let bottom = isBottom ?? false
        if (icao && isMultiAirportConfig(staticConfig)) {
            const airportBayId = resolveBayForAirport(icao, staticConfig.columnAirports)
            if (targetBayId && targetSectionId && targetBayId === airportBayId) {
                bayId = targetBayId
                sectionId = targetSectionId
                pos = position ?? 0
            } else {
                bayId = airportBayId
                sectionId = prefixedSectionId(bayId, 'arr')
                bottom = false
                pos = position ?? 0
            }
        } else if (targetBayId && targetSectionId) {
            bayId = targetBayId
            sectionId = targetSectionId
            pos = position ?? 0
        } else {
            const found = this.defaultVisibleSpecialPlacement([
                'pending_dep',
                'cleared',
                'push_start',
                'taxi_dep',
                'taxi_arr',
                'inbound',
                'ctr_dep',
                'ctr_arr',
            ])
            if (!found) return undefined
            bayId = found.bayId
            sectionId = found.sectionId
            pos = 0
        }

        // Insert at top: shift existing strips down (ARR addFromTop)
        if (!bottom && pos === 0 && position === undefined) {
            for (const s of this.getStripsForSection(bayId, sectionId, false)) {
                s.position += 1
                this.strips.set(s.id, s)
                flightStore.setStripAssignment(s.id, {
                    bayId,
                    sectionId,
                    position: s.position,
                    bottom: false,
                })
            }
        }

        // Framed blanks: no invented FRUL/WTC (T/AD templates must stay empty)
        const isFramedBlank =
            paperInfoKind === 'empty_frame' ||
            paperInfoKind === 'empty_arr' ||
            paperInfoKind === 'empty_dep'

        const strip: FlightStrip = {
            id: stripId,
            syncKey: stripId,
            callsign: '',
            aircraftType: '',
            wakeTurbulence: isFramedBlank ? undefined : 'M',
            flightRules: isFramedBlank ? undefined : 'V',
            adep: '',
            ades: '',
            stripType: 'note',
            bayId,
            sectionId,
            position: pos,
            bottom,
            noteText: '',
            airport: icao,
            ...(paperInfoKind ? { paperInfoKind } : {}),
        }

        this.strips.set(stripId, strip)
        return strip
    }

    /**
     * Local note/vehicle id may be `note:uuid` while VatIRIS echoes `NOTE:UUID`.
     */
    private findStripBySyncKey(syncKey: string): FlightStrip | undefined {
        const direct = this.strips.get(syncKey)
        if (direct) return direct
        for (const s of this.strips.values()) {
            if (stripMatchesRemoteKey(s, syncKey)) return s
        }
        return undefined
    }

    /**
     * Materialize a note/vehicle/anonymous-VFR strip from remote scribble sync (same syncKey/id).
     */
    ensureSyncedSpecialStrip(opts: {
        syncKey: string
        kind: 'note' | 'vehicle' | 'vfrDep' | 'vfrArr' | 'cross'
        paperInfoKind?: PaperInfoKind
        airport?: string
        callsign?: string
        aircraftType?: string
        bayId?: string
        sectionId?: string
        position?: number
        bottom?: boolean
    }): FlightStrip | undefined {
        const existing = this.findStripBySyncKey(opts.syncKey)
        if (existing) return existing
        if (opts.kind === 'note') {
            const strip = this.createNoteStrip(
                opts.bayId,
                opts.sectionId,
                opts.position,
                opts.bottom,
                opts.airport,
                opts.paperInfoKind,
            )
            if (!strip) return undefined
            // Re-key to remote syncKey
            this.strips.delete(strip.id)
            const moved: FlightStrip = { ...strip, id: opts.syncKey, syncKey: opts.syncKey }
            this.strips.set(moved.id, moved)
            return moved
        }
        if (opts.kind === 'vehicle') {
            const strip = this.createVehicleStrip(
                opts.bayId,
                opts.sectionId,
                opts.position,
                opts.bottom,
                opts.airport,
                opts.callsign,
            )
            if (!strip) return undefined
            this.strips.delete(strip.id)
            const moved: FlightStrip = {
                ...strip,
                id: opts.syncKey,
                syncKey: opts.syncKey,
                callsign: opts.callsign || strip.callsign,
            }
            this.strips.set(moved.id, moved)
            return moved
        }
        // Anonymous VFR DEP / ARR / CROSS (empty callsign) — create via flightStore with forced id
        const result = flightStore.createSpecialStrip(
            opts.kind,
            opts.callsign ?? '',
            opts.aircraftType,
            opts.airport,
            opts.bayId,
            opts.sectionId,
            opts.position,
            opts.bottom,
            opts.syncKey,
        )
        if (!result) return undefined
        const strip = result.strip
        const flight = flightStore.getFlight(strip.id)
        if (flight) {
            flight.deleted = false
            flight.manuallyDeleted = false
        }
        this.strips.set(strip.id, strip)
        return strip
    }

    /**
     * Update note text on a note strip.
     * Returns the updated strip, or undefined if not found.
     */
    updateNoteText(stripId: string, text: string): FlightStrip | undefined {
        const strip = this.strips.get(stripId)
        if (!strip || strip.stripType !== 'note') return undefined
        strip.noteText = text
        return strip
    }

    /**
     * Standard paper mark (column 4, 5, or 6 top). Persists on the flight so
     * the next strip rebuild keeps it.
     */
    updateStdMark(stripId: string, index: 1 | 2 | 3, text: string): FlightStrip | undefined {
        const strip = this.strips.get(stripId)
        if (!strip || strip.stripType === 'note' || strip.stripType === 'vehicle') return undefined
        const value = text.trim() || undefined
        const key = index === 1 ? 'stdMark1' : index === 2 ? 'stdMark2' : 'stdMark3'
        const flight = flightStore.getFlight(strip.callsign)
        if (flight) flight[key] = value
        strip[key] = value
        return strip
    }

    /**
     * Create a local vehicle strip (C/S, HP, STD) — no EuroScope flight link.
     */
    createVehicleStrip(
        targetBayId?: string,
        targetSectionId?: string,
        position?: number,
        isBottom?: boolean,
        airport?: string,
        callsign?: string,
    ): FlightStrip | undefined {
        // Uppercase so the id matches VatIRIS stripKey (server uppercases every key).
        const stripId = `veh:${crypto.randomUUID()}`.toUpperCase()
        const icao = airport?.toUpperCase()
        const cs = (callsign ?? '').trim().toUpperCase()

        let bayId: string
        let sectionId: string
        let pos: number
        let bottom = isBottom ?? false

        // RTC: place in selected airport column (drop target only if same column)
        if (icao && isMultiAirportConfig(staticConfig)) {
            const airportBayId = resolveBayForAirport(icao, staticConfig.columnAirports)
            if (targetBayId && targetSectionId && targetBayId === airportBayId) {
                bayId = targetBayId
                sectionId = targetSectionId
                pos = position ?? 0
            } else {
                bayId = airportBayId
                sectionId = prefixedSectionId(bayId, 'app')
                bottom = false
                pos = position ?? 0
            }
        } else if (targetBayId && targetSectionId) {
            bayId = targetBayId
            sectionId = targetSectionId
            pos = position ?? 0
        } else {
            const found = this.defaultVisibleSpecialPlacement([
                'pending_dep',
                'cleared',
                'push_start',
                'taxi_dep',
                'taxi_arr',
                'inbound',
                'ctr_dep',
                'ctr_arr',
            ])
            if (!found) return undefined
            bayId = found.bayId
            sectionId = found.sectionId
            pos = 0
        }

        const strip: FlightStrip = {
            id: stripId,
            callsign: cs,
            aircraftType: '',
            wakeTurbulence: 'M',
            flightRules: 'V',
            adep: '',
            ades: '',
            stripType: 'vehicle',
            syncKey: stripId,
            bayId,
            sectionId,
            position: pos,
            bottom,
            hp: '',
            std: '',
            airport: icao,
        }

        this.strips.set(stripId, strip)
        return strip
    }

    /**
     * Update a field on a local vehicle strip (broadcast to all EFS clients; no ES).
     */
    updateVehicleStripField(
        stripId: string,
        field: 'callsign' | 'hp' | 'std',
        text: string,
    ): FlightStrip | undefined {
        const strip = this.strips.get(stripId)
        if (!strip || strip.stripType !== 'vehicle') return undefined
        const value = text.trim()
        if (field === 'callsign') strip.callsign = value
        else if (field === 'hp') strip.hp = value || undefined
        else strip.std = value || undefined
        return strip
    }

    /**
     * Manually delete a strip (user-initiated from context menu)
     * Returns the strip ID if successfully deleted, undefined otherwise
     */
    manualDeleteStrip(stripId: string): string | undefined {
        const strip = this.strips.get(stripId)
        if (!strip) return undefined

        // Anonymous VFR/CROSS: flight is keyed by strip id (`vfrdep:uuid`), not empty callsign
        const flight =
            flightStore.getFlight(strip.callsign) ||
            (isAnonymousSpecialStripId(strip.id) ? flightStore.getFlight(strip.id) : undefined)

        // Per-strip delete in multiAirport — do not cascade to sibling CS@ICAO strips
        flightStore.markStripManuallyDeleted(stripId)

        if (flight) {
            flight.lastDeleteRule = 'manual'
            const stillActive = flightStore.hasActiveStripAssignmentForCallsign(
                strip.callsign || strip.id,
            )
            if (!stillActive) {
                flight.deleted = true
                flight.manuallyDeleted = true
            }
        }

        this.stashDeletedStrip(strip, 'manual')
        this.strips.delete(stripId)

        console.log(`Strip ${stripId} manually deleted by user`)
        return stripId
    }

    /** List soft-deleted strips for trash recovery UI (newest first). */
    getDeletedStripInfos(): DeletedStripInfo[] {
        pruneTrashMap(this.deletedStrips)
        return [...this.deletedStrips.values()]
            .map(({ strip, deletedAt, reason, ruleId, ruleName, pilotDisconnected, disconnectKind }) => ({
                stripId: strip.id,
                callsign:
                    strip.callsign ||
                    (strip.stripType === 'note'
                        ? '(note)'
                        : strip.stripType === 'vehicle'
                          ? '(vehicle)'
                          : anonymousSpecialStripKind(strip.id) === 'vfrDep'
                            ? '(VFR DEP)'
                            : anonymousSpecialStripKind(strip.id) === 'vfrArr'
                              ? '(VFR ARR)'
                              : anonymousSpecialStripKind(strip.id) === 'cross'
                                ? '(CROSS)'
                                : strip.id),
                stripType: strip.stripType,
                adep: strip.adep,
                ades: strip.ades,
                aircraftType: strip.aircraftType,
                sectionId: strip.sectionId,
                bayId: strip.bayId,
                noteText: strip.noteText,
                deletedAt,
                reason,
                ruleId,
                ruleName,
                pilotDisconnected,
                disconnectKind,
            }))
            .sort((a, b) => b.deletedAt - a.deletedAt)
    }

    /**
     * Restore a soft-deleted strip from the trash.
     * Clears deleted flags and recreates the strip in the rule-chosen (or previous) section.
     * If the flight was PARK'd (delete_parked), clears PARK so delete rules don't hide it again.
     */
    restoreDeletedStrip(stripId: string): { strip: FlightStrip; clearedPark: boolean } | undefined {
        const entry = this.deletedStrips.get(stripId)
        if (!entry) return undefined
        const saved = entry.strip
        this.deletedStrips.delete(stripId)

        let clearedPark = false
        const flight =
            flightStore.getFlight(saved.callsign) ||
            (isAnonymousSpecialStripId(saved.id) ? flightStore.getFlight(saved.id) : undefined)

        // RTC: bare callsign trash entries must not recreate a dual beside CS@ICAO
        let restoreId = saved.id
        if (
            flight &&
            isMultiAirportConfig(staticConfig) &&
            saved.callsign &&
            !parseStripAirportId(saved.id)
        ) {
            const relevant = getRelevantActiveAirports(
                flight,
                staticConfig.activeAirports ?? staticConfig.myAirports,
            )
            const airport =
                saved.airport && relevant.includes(saved.airport)
                    ? saved.airport
                    : relevant[0]
            if (airport) {
                restoreId = stripIdForAirport(saved.callsign, airport)
                const existing = this.strips.get(restoreId)
                if (existing) {
                    flightStore.clearStripManuallyDeleted(restoreId)
                    flight.deleted = false
                    flight.manuallyDeleted = false
                    flight.deletedByBeyondRange = false
                    flight.lastDeleteRule = undefined
                    flight.noSectionFound = false
                    console.log(
                        `Strip ${stripId} restore skipped — ${restoreId} already on bay`,
                    )
                    return { strip: existing, clearedPark: false }
                }
            }
        }

        flightStore.clearStripManuallyDeleted(stripId)
        if (restoreId !== stripId) flightStore.clearStripManuallyDeleted(restoreId)

        if (flight) {
            flight.deleted = false
            flight.manuallyDeleted = false
            flight.deletedByBeyondRange = false
            flight.lastDeleteRule = undefined
            flight.noSectionFound = false
            // Restoring a PARK/TERM soft-delete: clear PARK, sync NOSTATE to ES, and
            // suppress delete_parked / Auto PARK until explicit TERM (ES may still report PARK).
            const parkTrash =
                entry.ruleId === 'delete_parked' ||
                entry.ruleId === 'delete_parked_local' ||
                flight.groundstate === 'PARK' ||
                saved.groundstate === 'PARK'
            if (parkTrash) {
                if (flight.groundstate === 'PARK') {
                    flight.groundstate = ''
                }
                flight.groundstateClearedUntil = Date.now() + 15_000
                flight.suppressParkDelete = true
                clearedPark = true
            }
        }

        // Prefer current section rules; fall back to SYSTEM INBOUND, then saved place
        let bayId = saved.bayId
        let sectionId = saved.sectionId
        const restoreAirport = parseStripAirportId(restoreId)?.airport
        if (flight) {
            const scoped = restoreAirport
                ? withAirportScope(staticConfig, restoreAirport)
                : staticConfig
            const target = determineSectionForFlight(flight, scoped, restoreAirport)
            if (target) {
                bayId = target.bayId
                sectionId = target.sectionId
            } else {
                const sysId = 'system_inbound'
                const sysBay = staticConfig.layout.bays.find((b) =>
                    b.sections.some((s) => s.id === sysId),
                )
                if (sysBay) {
                    bayId = sysBay.id
                    sectionId = sysId
                }
            }
        }

        // Insert at top of section (shift others down)
        const sectionStrips = this.getStripsForSection(bayId, sectionId, false)
            .filter((s) => s.id !== saved.id && s.id !== restoreId)
            .sort((a, b) => a.position - b.position)
        for (const s of sectionStrips) {
            s.position += 1
            this.strips.set(s.id, s)
            flightStore.setStripAssignment(s.id, {
                bayId,
                sectionId,
                position: s.position,
                bottom: false,
            })
        }

        // Notes / unmatched specials: restore snapshot
        if (saved.stripType === 'note' || saved.stripType === 'vehicle' || !flight) {
            const restored: FlightStrip = {
                ...saved,
                id: restoreId,
                bayId,
                sectionId,
                position: 0,
                bottom: false,
                actions: undefined,
            }
            this.strips.set(restored.id, restored)
            console.log(`Strip ${restoreId} restored from trash → ${sectionId}`)
            return { strip: restored, clearedPark }
        }

        const restored = flightStore.restoreStripToSection(restoreId, flight, bayId, sectionId, 0)
        if (restored) {
            this.strips.set(restored.id, restored)
            console.log(
                `Strip ${restored.id} restored from trash → ${sectionId}` +
                    (clearedPark ? ' (cleared PARK)' : '')
            )
            return { strip: restored, clearedPark }
        }

        // Fallback: put saved strip back (as restoreId in multi)
        const fallback: FlightStrip = {
            ...saved,
            id: restoreId,
            airport: restoreAirport ?? saved.airport,
            bayId,
            sectionId,
            position: 0,
            bottom: false,
        }
        this.strips.set(fallback.id, fallback)
        console.log(`Strip ${restoreId} restored from trash (snapshot) → ${sectionId}`)
        return { strip: fallback, clearedPark }
    }

    // Clean up trailing gaps - returns deleted keys
    private cleanupGaps(bayId: string, sectionId: string): string[] {
        const strips = this.getStripsForSection(bayId, sectionId, false)
        const stripCount = strips.length
        const deletedKeys: string[] = []

        this.gaps.forEach((gap, key) => {
            if (gap.bayId === bayId && gap.sectionId === sectionId && gap.index >= stripCount) {
                this.gaps.delete(key)
                deletedKeys.push(key)
            }
        })

        return deletedKeys
    }

    // Adjust gap indices when strips are moved - returns affected and deleted gaps
    private adjustGapsForMove(
        bayId: string,
        sectionId: string,
        fromIndex: number,
        toIndex: number
    ): { affected: Gap[], deleted: string[] } {
        const sectionGaps = this.getGapsForSection(bayId, sectionId)
        const affected: Gap[] = []
        const deleted: string[] = []

        // Calculate new indices
        const updates: { oldKey: string, gap: Gap, newIndex: number }[] = []

        sectionGaps.forEach(gap => {
            let newIndex = gap.index

            if (fromIndex < toIndex) {
                // Moving down
                if (gap.index > fromIndex && gap.index <= toIndex) {
                    newIndex = gap.index - 1
                }
            } else {
                // Moving up
                if (gap.index >= toIndex && gap.index < fromIndex) {
                    newIndex = gap.index + 1
                }
            }

            if (newIndex !== gap.index) {
                updates.push({
                    oldKey: gapKey(bayId, sectionId, gap.index),
                    gap,
                    newIndex
                })
            }
        })

        // Apply updates
        updates.forEach(({ oldKey, gap, newIndex }) => {
            this.gaps.delete(oldKey)
            deleted.push(oldKey)

            const newGap: Gap = { ...gap, index: newIndex }
            const newKey = gapKey(bayId, sectionId, newIndex)
            this.gaps.set(newKey, newGap)
            affected.push(newGap)
        })

        return { affected, deleted }
    }

    // Shift all gap indices in a section down by 1 (for add-from-top)
    // Returns the new gaps and the keys of deleted gaps (for client notification)
    shiftGapsDown(bayId: string, sectionId: string): { shiftedGaps: Gap[], deletedGapKeys: string[] } {
        const sectionGaps = this.getGapsForSection(bayId, sectionId)
        const shiftedGaps: Gap[] = []
        const deletedGapKeys: string[] = []

        // Collect gaps to update (we need to delete old keys and create new ones)
        const updates: { oldKey: string, gap: Gap }[] = []

        sectionGaps.forEach(gap => {
            updates.push({
                oldKey: gapKey(bayId, sectionId, gap.index),
                gap
            })
        })

        // Apply updates: delete old keys, create new gaps with incremented indices
        updates.forEach(({ oldKey, gap }) => {
            this.gaps.delete(oldKey)
            deletedGapKeys.push(oldKey)

            const newGap: Gap = { ...gap, index: gap.index + 1 }
            const newKey = gapKey(bayId, sectionId, newGap.index)
            this.gaps.set(newKey, newGap)
            shiftedGaps.push(newGap)
        })

        return { shiftedGaps, deletedGapKeys }
    }

    // Recompute strip positions and sync flightStore assignments
    recomputePositions(bayId: string, sectionId: string, bottom: boolean) {
        const strips = this.getStripsForSection(bayId, sectionId, bottom)
        strips.forEach((strip, index) => {
            strip.position = index
            flightStore.setStripAssignment(strip.id, {
                bayId,
                sectionId,
                position: index,
                bottom,
            })
        })
    }

    /**
     * Apply an explicit top-zone order (e.g. freeze TOBT/TSAT visual order into MAN).
     * Syncs flightStore assignments so add-from-top / regenerate keep the frozen sequence.
     */
    reorderTopStrips(bayId: string, sectionId: string, stripIds: string[]): FlightStrip[] {
        const current = this.getStripsForSection(bayId, sectionId, false)
        if (current.length === 0) return []

        const byId = new Map(current.map((s) => [s.id, s]))
        const ordered: FlightStrip[] = []
        for (const id of stripIds) {
            const strip = byId.get(id)
            if (strip) {
                ordered.push(strip)
                byId.delete(id)
            }
        }
        // Keep any strips omitted from stripIds in prior relative order at the end
        for (const strip of current) {
            if (byId.has(strip.id)) ordered.push(strip)
        }

        ordered.forEach((strip, index) => {
            strip.position = index
            // Object form: do not mark lastSectionRule=manual (order freeze ≠ section override)
            flightStore.setStripAssignment(strip.id, {
                bayId,
                sectionId,
                position: index,
                bottom: false,
            })
        })
        flightStore.resetPositionCounter(bayId, sectionId, ordered.length)
        return ordered
    }
}

// Singleton instance
export const store = new EfsStore()
