// Flight data types - raw data from EuroScope plugin

/**
 * Ground state values from EuroScope
 * Empty string means no groundstate set (aircraft not on ground or state unknown)
 */
export type GroundState = '' | 'NSTS' | 'STUP' | 'PUSH' | 'TAXI' | 'TXIN' | 'DEPA' | 'ARR' | 'LINEUP' | 'ONFREQ' | 'DE-ICE' | 'PARK'

/**
 * Raw flight data built from EuroScope plugin messages.
 * This represents the current known state of a flight.
 */
export interface Flight {
    callsign: string

    // Flight plan data (from flightPlanDataUpdate)
    origin?: string           // ADEP - departure aerodrome
    destination?: string      // ADES - destination aerodrome
    alternate?: string        // ALTN - alternate aerodrome
    aircraftType?: string
    wakeTurbulence?: string   // L/M/H/J
    /** EuroScope engine type: P piston, T turboprop, J jet, E electric, ? unknown */
    engineType?: string
    /** Raw EuroScope GetAircraftInfo — ICAO (A20N/M-VW/C) or FAA (PC24/G) */
    aircraftInfo?: string
    /** EuroScope GetCapibilities letter (FAA-style: G/W/R/…) */
    capabilities?: string
    /** EuroScope IsRvsm() */
    rvsm?: boolean
    /** ICAO field 10a equipment (e.g. VW or SG) — parsed/converted */
    equipment?: string
    /** ICAO field 10b surveillance (e.g. C) — parsed/converted */
    surveillance?: string
    /**
     * EQUIP box when FAA-sourced — TopSky form e.g. "G (SDFGRY/H)".
     * When unset, UI shows ICAO equipment + surveillance in the split boxes.
     */
    equipmentDisplay?: string
    /** FAA equipment letter when format is faa (edit value; conversion is display-only) */
    faaEquipment?: string
    flightRules?: string      // I/V/Y/Z
    /** EuroScope communication type: V voice, R receive-only, T text, 0 unassigned */
    communicationType?: string
    route?: string
    /**
     * EuroScope GetExtractedRoute point names (space-joined), airway-expanded.
     * Used for FPR/DCT waypoint lists; falls back to filed `route` when absent.
     */
    extractedRoute?: string
    /** Filed cruise TAS (N0448 / M078) — from FPL route group or VATSIM cruise_tas */
    tas?: string
    eobt?: string              // Estimated Off Block Time (HHmm)
    /** DOF from item 18 (YYMMDD) when present */
    eobd?: string
    /** Filed EET from FPL (HHmm) — GetEnrouteHours/Minutes */
    filedEet?: string
    /** Fuel endurance from FPL item 19 (HHmm) */
    endurance?: string
    /** Pilot-in-command name (item 19 C/ or EuroScope GetPilotName) */
    pilotName?: string
    ete?: number               // ES prediction points ≈ minutes (ETB approx)
    /** Minutes until entry into my sectors (ES GetSectorEntryMinutes); 0 = inside */
    sectorEntryMin?: number
    /** Flight plan item 18 remarks (from EuroScope GetRemarks) */
    fplRemarks?: string
    /** Previous assigned SSR before last change (PSSR) */
    previousSquawk?: string

    // Route assignments
    sid?: string              // Standard Instrument Departure
    /** Controller-selected SID for strip display (wins over first-FPL-point fallback) */
    sidDisplayOverride?: string
    star?: string             // Standard Terminal Arrival Route
    depRwy?: string           // Departure runway
    arrRwy?: string           // Arrival runway

    // Controller assigned data (from controllerAssignedDataUpdate)
    controller?: string       // Tracking controller callsign
    /** Tracking controller sector indicator (EuroScope position ID) */
    controllerId?: string
    handoffTargetController?: string  // Controller receiving handoff (if any)
    /** Handoff target sector indicator (EuroScope position ID) */
    handoffTargetControllerId?: string
    /**
     * Sticky after any peer assumes our outbound handoff (SAAB all-text amber).
     * Cleared when we track the flight again or outbound is refused.
     */
    transferOutAccepted?: boolean
    nextController?: string       // Next controller callsign
    nextControllerFrequency?: number // Next controller frequency
    squawk?: string
    rfl?: number              // Requested/Final flight level (feet)
    cfl?: number              // Cleared flight level (feet), 0=use RFL, 1=ILS/CA, 2=visual/VA
    /** EuroScope exit coordination altitude / XFL (feet); 0 = none */
    xfl?: number
    /**
     * True after at least one controllerAssignedDataUpdate for this flight.
     * Used to avoid TopSky SSR allocate before ES has reported existing ASSR
     * (reload/refresh race: FPD+radar can create strips before CAD with squawk).
     */
    controllerAssignedSeen?: boolean
    /** Auto dep prep (squawk+CFL) already attempted for this flight */
    autoDepPrepDone?: boolean
    /** TopSky approach clearance type (CAT2/CAT3/OS/…) when cfl is 1 or 2 */
    approachType?: string
    groundstate?: GroundState
    clearance?: boolean       // Clearance flag (EuroScope CLR)
    /** Paper FPS col 4: clearance has been read */
    clearanceRead?: boolean
    /** Paper FPS col 5: CLR correct — toggles EuroScope CLR flag */
    clearanceReadback?: boolean
    /** Standard paper strip marks (columns 4–6 top). "✓" or free text. */
    stdMark1?: string
    stdMark2?: string
    stdMark3?: string
    /**
     * Next createStrip is a fresh paper reprint — do not derive CLR read/correct
     * from EuroScope clearance (strip starts clean; CAD may set them again later).
     */
    paperFreshPrint?: boolean
    stand?: string            // Parking stand/gate

    // Speed/altitude assignments
    asp?: number              // Assigned speed (knots)
    mach?: number             // Assigned mach number
    arc?: number              // Assigned rate of climb/descent
    ahdg?: number             // Assigned heading (0 = no heading)
    /** TopSky AHD special: localizer (`/LLZ/` scratch) — strip shows LLZ */
    llz?: boolean
    direct?: string           // Direct to waypoint (empty = no direct)

    // DCL (Data-Link Clearance) state
    dclStatus?: 'REQUEST' | 'INVALID' | 'SENT' | 'WILCO' | 'UNABLE' | 'REJECTED' | 'DONE'
    /** Paper: DCL mark dismissed; left CLR check hidden until the next read click. */
    paperClrReadSuppressed?: boolean
    /** Paper: DCL word dismissed; stays off when the left check is restored. */
    dclDismissed?: boolean
    /** Peer EFS sync: show DCL in the paper CLR-read box without local Hoppie state. */
    syncedDclMark?: boolean
    dclMessage?: string           // Original pilot request text
    /** Pilot telex had free-text after ATIS — force manual DCL (no ACK CLR / auto-send). */
    dclRequestHasRemarks?: boolean
    /** ATIS letter from pilot PREDEP request (#75). */
    dclRequestAtis?: string
    dclClearance?: string         // Filled-out clearance template for preview
    dclSeqNumber?: number         // Our CPDLC sequence number (to match WILCO/UNABLE)
    dclPdcNumber?: number         // PDC number for this clearance
    dclSentAt?: number            // Timestamp when clearance was sent (for timeout)
    dclRequestedAt?: number       // Timestamp when DCL request was received (for request timeout)

    // vIFF / CDM (departing IFR)
    tobt?: string                 // Target Off Block Time (HHmm) — CDM airports (ESSA)
    tsat?: string                 // Target Startup Approval Time (HHmm) — CDM airports (ESSA)
    ttot?: string                 // Target Take Off Time (HHmm) — CDM airports (ESSA)
    tobtSetBy?: 'P' | 'A'         // Who set TOBT: Pilot or ATC
    /** Timestamp when EFS set tobtSetBy (keep optimistic A briefly across HTTP polls) */
    tobtSetByAt?: number
    /** Actual Start-up Request Time (HHmm) — CDM ASRT / Ready Startup */
    asrt?: string
    /** TSAT communicated to pilot (HHmm) — CDM annotation TSAC */
    tsac?: string
    /** CTOT communicated to pilot (HHmm) — CDM annotation CTOC */
    ctoc?: string
    /** QNH (hPa) last given to the pilot — highlight top ▲ when ATIS QNH differs */
    qnhGiven?: number
    /** SAAB QNH chip manual red remind (synced); omit = off */
    qnhRemind?: boolean
    /** ATIS letter stamped with QNH (paper FPS col 6) */
    atisGiven?: string
    /** SAAB top-expander SIG: remind / done (synced); omit = off */
    sigState?: 'remind' | 'done'
    /**
     * TopSky WEATHER manual alert (MET / WX_) — EFS UI state.
     * Kept when scratch WX_ is cleared (TopSky consume or DEP airborne).
     */
    weatherGiven?: boolean
    /**
     * Until this timestamp, ignore CAD WX_ setting weatherGiven
     * (we just pulsed WX_ to toggle TopSky alert off).
     */
    weatherGivenHoldOffUntil?: number
    taxiMinutes?: number          // Taxi time from CDM (for TOBT updates)
    ctot?: string                 // Calculated Take Off Time (HHmm)
    /** Had CTOT, now cancelled (cdmSts SLC) — strip shows SCL in CTOT slot */
    ctotCancelled?: boolean
    /** Epoch ms: CTOT cleared recently; allow SLC on a later poll to latch cancel */
    ctotClearedAt?: number
    /** ES scratch has echoed our leading ` SLC` at least once (so a later absence is manual removal). */
    slcScratchSeen?: boolean
    /** Controller removed ` SLC` from the ES scratch — do not re-add until live CTOT / SLC resets. */
    slcScratchCleared?: boolean
    cdmSts?: string               // Network status e.g. 'REA', 'FLS-CDM'/'CDM-FLS', 'FLS-NRA', 'COMPLY', 'AIRB'
    /** Dev spoof holds cdmSts so the vIFF poll cannot wipe FLS/REA/SLC. */
    cdmStsPinned?: boolean
    /** vIFF depAirport `informed` / DPI INFORMED/1 — CDM SEND/PM green + hide red P */
    cdmInformed?: boolean
    ctotReason?: string           // mostPenalisingRegulation
    /** Last TOBT from local CDM_data_*.txt (EuroScope) — preferred over lagging HTTP */
    localCdmTobt?: string
    localCdmTsat?: string
    localCdmTtot?: string
    localCdmAt?: number

    // Controller remarks (from scratchpad values starting with ".")
    remarks?: string
    /** Holding point — shown on strip; may be omitted from ES scratch after CFTO/airborne */
    hp?: string
    /**
     * HP was removed from EuroScope scratch (airborne / CFTO) but kept on the
     * strip until the strip is deleted. Scratch echoes must not wipe `hp`.
     */
    hpScratchCleared?: boolean
    /** Hold short — VCH strip annotation 4 (TAG_STRIP_ANNO_HOS), max 5 chars */
    hs?: string
    /** VCH pending request — annotation 2 (C/P/S/T/D) */
    vchRequest?: 'C' | 'P' | 'S' | 'T' | 'D'
    /** Departure Coordination done — strip annotation 6 ("DepC"; legacy "EST") */
    coo?: boolean
    /** ACC coordination proposal pending (REQUESTED_BY_OTHER on exit or entry) */
    exitCoordPending?: boolean
    /** Outbound exit coordination pending (REQUESTED_BY_ME) */
    exitCoordOutbound?: boolean
    /** ACC refused our outbound XFL / DEP COORD */
    exitCoordRefused?: boolean
    exitCoordPoint?: string
    exitCoordAltitude?: number
    // Backend-managed state flags
    /**
     * Cached ESSA STD conflict: stand occupied/planned by other ground traffic,
     * or BLOCKS/LIMITS/closed. Mirrored onto FlightStrip.standBlocked (amber STD).
     */
    standBlocked?: boolean
    /** Cleared to land — VCH strip annotation 3 ("CTL") */
    clearedToLand?: boolean
    missedApproach?: boolean  // Aircraft on missed approach (TopSky MISAP_ and/or EFS soft G/A)
    /**
     * EFS soft go-around — strip annotation 5 ("EFSGA"), synced via ES to other EFS users.
     * Not TopSky MISAP_ (paper mode keeps TopSky G/A automation separate).
     */
    efsGoAround?: boolean
    /**
     * Until this timestamp, keep soft EFS missedApproach against empty-scratch CAD
     * while annotation echo catches up.
     */
    missedApproachHoldUntil?: number
    /**
     * Until this timestamp, keep controller-set CTL against TopSky MISAP_ CAD that
     * would clear CTL and re-assert missed approach (race after CTL / CTL_GS).
     */
    clearedToLandHoldUntil?: number
    /** ROF requester login callsign (/LAM/ROF/{cs} or /EFSROF/…/{cs}; until transfer) */
    rofRequestFrom?: string
    /** Epoch ms until inbound ROF SI/XFER flash ends (request itself stays until XFER) */
    rofFlashUntil?: number
    airborne?: boolean        // Aircraft is airborne after departure
    /** Actual Time of Departure (HHmm UTC) — stamped when leaving ground at origin */
    atd?: string
    /** Actual Time of Arrival (HHmm UTC) — stamped when landing at destination */
    ata?: string
    deleted?: boolean         // Strip is soft-deleted (hidden from user)
    manuallyDeleted?: boolean // Strip was manually deleted by user (won't auto-restore)
    noSectionFound?: boolean  // No section rule matched this flight (logged once)
    deletedByBeyondRange?: boolean // Deleted by beyond-range rule (arrivals auto-restore when in range)
    /**
     * FPL fingerprint captured when delete_parked* soft-deleted the strip.
     * A later outbound FPL with a different fingerprint auto-revives a new dep cycle.
     */
    parkTrashFplKey?: string

    // Rule tracking
    lastSectionRule?: string  // ID of the last section rule that matched, or 'manual' for manual drag, 'default' for default section
    lastDeleteRule?: string   // ID of the delete rule that caused soft-deletion
    /**
     * Fingerprint of ES-ish state when section was manually / sync-placed.
     * While lastSectionRule==='manual' and this still matches, rules must not yank the strip.
     */
    placementStickyKey?: string
    /**
     * RTC DEP sequence tier last applied (0=PUSH/STUP, 1=cleared, 2=pending).
     * When the tier advances in the same bay*_dep section, strip moves to the
     * bottom of the new tier.
     */
    lastRtcDepSeqTier?: number

    // Special strip tracking
    synthetic?: boolean       // Flight was created from UI (VFR DEP/ARR/CROSS), not from EuroScope

    /** Until this timestamp, ignore plugin clears of handoffTarget (EFS-initiated XFER optimistic) */
    handoffOptimisticUntil?: number
    /** Until this timestamp, ignore empty tracking echoes after EFS ASSUME */
    ownershipOptimisticUntil?: number
    /**
     * Inbound handoff was marked by Handover Assistant (EFSHO scratch).
     * Relieving EFS with auto-assume ON will ASSUME when handoff targets us.
     */
    handoverAssistantInbound?: boolean
    /** Scratch pad currently holds the EFSHO handover token. */
    efshoOnScratch?: boolean
    /** We wrote the EFSHO token (outgoing Handover Assistant). Do not wipe our own label. */
    efshoSetByMe?: boolean
    /** Last time we pushed a scratch restore to drop EFSHO from the label. */
    efshoClearAt?: number
    /** Until this timestamp, ignore stale non-empty groundstate from ES after NOSTATE clear */
    groundstateClearedUntil?: number
    /**
     * After trash restore of a PARK/TERM soft-delete: skip delete_parked / Auto PARK
     * until the controller explicitly TERMs again (or the flight disconnects).
     */
    suppressParkDelete?: boolean
    /**
     * Until this timestamp, ignore ES groundstate that differs from EFS-set value
     * (e.g. TopSky still reports ARR while aircraft is on runway after TXI).
     */
    groundstateHoldUntil?: number
    /**
     * Groundstate before READY (DE-ICE). Restored when cancelling READY transfer / re-assume.
     */
    groundstateBeforeReady?: GroundState
    /**
     * True while TopSky scratch is continuously MISAP_. Rising edge sets missedApproach;
     * sticky MISAP_ alone must not keep G/A section routing after MA was cleared.
     */
    misapScratchLatched?: boolean
    /**
     * Until this timestamp, ignore ES clearance that differs from EFS-set value
     * (stale CAD echo after CLR correct / voice CLR / drag setClearance).
     */
    clearanceHoldUntil?: number
    /**
     * Until this timestamp, ignore empty scratch for remarks/HP.
     * Set when TopSky protocol scratch (/ROF/…) is about to be cleared so wipe does not clear strip fields.
     */
    scratchFieldsHoldUntil?: number

    // Radar position data
    currentAltitude?: number  // Current altitude from radar in feet
    latitude?: number         // Current latitude from radar
    longitude?: number        // Current longitude from radar
    groundSpeed?: number      // Ground speed in knots from radar
    /** Track heading degrees from radar (stand occupancy orientation) */
    heading?: number

    // Timestamps
    firstSeen?: number        // When flight was first seen (Date.now())
    lastUpdate?: number       // Last update timestamp
}

/**
 * Check if a flight has minimum required data to produce a strip
 */
export function flightHasRequiredData(flight: Flight): boolean {
    return !!(
        flight.callsign &&
        flight.origin &&
        flight.destination
    )
}

// Plugin message types

export interface FlightPlanDataUpdateMessage {
    type: 'flightPlanDataUpdate'
    callsign: string
    // Core flight plan data
    origin?: string           // ADEP
    destination?: string      // ADES
    alternate?: string        // ALTN
    aircraftType?: string
    wakeTurbulence?: string   // L/M/H/J
    /** EuroScope engine type: P/T/J/E/? */
    engineType?: string
    /** Raw EuroScope GetAircraftInfo — ICAO or FAA (PC24/G) */
    aircraftInfo?: string
    /** EuroScope GetCapibilities letter */
    capabilities?: string
    /** EuroScope IsRvsm() */
    rvsm?: boolean
    flightRules?: string      // I/V/Y/Z
    /** EuroScope communication type: V voice, R receive-only, T text, 0 unassigned */
    communicationType?: string
    route?: string
    /** Space-joined GetExtractedRoute point names (airway-expanded) */
    extractedRoute?: string
    /**
     * Filed TAS from EuroScope GetTrueAirspeed (knots), or preformatted "N0430".
     */
    tas?: number | string
    eobt?: string              // Estimated Off Block Time (HHmm)
    /** Filed EET HHmm from GetEnrouteHours/Minutes */
    filedEet?: string
    /** Fuel endurance HHmm from GetFuelHours/Minutes */
    endurance?: string
    /** Pilot name from GetPilotName */
    pilotName?: string
    ete?: number               // ES prediction points ≈ minutes to destination
    /** Minutes until entry into my sectors (0 = inside); omit when -1 / never */
    sectorEntryMin?: number
    /** Filed cruise altitude from FPL (feet) — used when RFL/CAD final is unset */
    altitude?: number
    rfl?: number              // Requested flight level (feet)
    /** EuroScope exit coordination altitude / XFL (feet); 0 = none */
    xfl?: number
    /** ACC counter-proposal pending (REQUESTED_BY_OTHER) */
    exitCoordPending?: boolean
    /** Outbound exit coordination pending (REQUESTED_BY_ME) */
    exitCoordOutbound?: boolean
    /** ACC refused our outbound XFL / DEP COORD */
    exitCoordRefused?: boolean
    exitCoordPoint?: string
    exitCoordAltitude?: number
    /** Plugin: XFL/exit coordination was accepted → auto DepC */
    exitCoordAccepted?: boolean
    /** Flight plan item 18 remarks */
    fplRemarks?: string
    // Route data from UpdateRoute()
    arrRwy?: string
    star?: string
    depRwy?: string
    sid?: string
    controller?: string
    controllerId?: string
    handoffTargetController?: string
    handoffTargetControllerId?: string
    nextController?: string
    nextControllerFrequency?: number // Next controller frequency
}

export interface ControllerAssignedDataUpdateMessage {
    type: 'controllerAssignedDataUpdate'
    callsign: string
    controller?: string
    controllerId?: string
    handoffTargetController?: string
    handoffTargetControllerId?: string
    squawk?: string
    rfl?: number
    cfl?: number
    /** EuroScope exit coordination altitude / XFL (feet); 0 = none */
    xfl?: number
    /** ACC counter-proposal pending (REQUESTED_BY_OTHER) */
    exitCoordPending?: boolean
    /** Outbound exit coordination pending (REQUESTED_BY_ME) */
    exitCoordOutbound?: boolean
    /** ACC refused our outbound XFL / DEP COORD */
    exitCoordRefused?: boolean
    exitCoordPoint?: string
    exitCoordAltitude?: number
    /** Plugin: XFL/exit coordination was accepted → auto DepC */
    exitCoordAccepted?: boolean
    groundstate?: GroundState
    clearance?: boolean
    /**
     * True when this CAD is a CTR_DATA_TYPE_CLEARENCE_FLAG edge (explicit set/clear).
     * Bulk Refresh/FPL dumps omit clearance:false; non-edge false must not wipe known CLR.
     */
    clearanceEdge?: boolean
    /**
     * Plugin `.efs refresh` / annotation EFSREF bulk dump.
     * Authoritative **positive** sync: apply present fields; omitted/empty/falsey
     * bulk fields must not wipe known-good EFS state (same defenses as cold start).
     */
    bulkRefresh?: boolean
    /** VCH CTL — strip annotation 3 */
    clearedToLand?: boolean
    /** EFS soft G/A — strip annotation 5 ("EFSGA") */
    efsGoAround?: boolean
    /** EuroScope communication type: V/R/T/0 */
    communicationType?: string
    scratch?: string          // Raw scratchpad value (unrecognized by plugin, e.g. "MISAP_" or "")
    /**
     * Ground Radar "Arrival stand" list item (tag code 2).
     * Published before the GRP/S scratch broadcast that arrives with the handoff.
     * Also polled for departures (origin at our airports) — same tag holds the gate.
     * Applied when origin or destination is one of our airports.
     */
    arrivalStand?: string
    /** VCH hold short — strip annotation 4 (empty string clears) */
    hs?: string
    /** VCH pending request — annotation 2 (C/P/S/T/D or empty) */
    vchRequest?: string
    /** Departure Coordination — strip annotation 6 ("DepC") */
    coo?: boolean
    stand?: string
    asp?: number
    mach?: number
    arc?: number
    ahdg?: number
    direct?: string
    /** Present when CAD arrives before / without a separate FPL message */
    origin?: string
    destination?: string
    alternate?: string
    aircraftType?: string
}

export interface FlightPlanDisconnectMessage {
    type: 'flightPlanDisconnect'
    callsign: string
}

export interface FlightStripPushedMessage {
    type: 'flightPlanFlightStripPushed'
    callsign: string
    sender?: string
    target?: string
}

export interface ControllerPositionUpdateMessage {
    type: 'controllerPositionUpdate'
    callsign: string
    position: string
    name: string
    frequency: number
    rating: number
    facility: number
    sector: string
    controller: boolean
    me: boolean
}

export interface ControllerDisconnectMessage {
    type: 'controllerDisconnect'
    callsign: string
}

export interface MyselfUpdateMessage {
    type: 'myselfUpdate'
    callsign: string
    name: string
    frequency: number
    rating: number
    facility: number
    sector: string
    /** EuroScope position ID (sector indicator), e.g. "GG" */
    position?: string
    controller: boolean
    pluginVersion: string
    rwyconfig: Record<string, Record<string, { arr?: boolean; dep?: boolean }>>
}

export interface RadarTargetPositionUpdateMessage {
    type: 'radarTargetPositionUpdate'
    callsign: string
    controller?: string
    controllerId?: string
    handoffTargetController?: string
    handoffTargetControllerId?: string
    nextController?: string
    nextControllerFrequency?: number // Next controller frequency
    ete?: number
    /** Minutes until entry into my sectors (0 = inside); omit when -1 / never */
    sectorEntryMin?: number
    altitude: number      // Current altitude in feet
    groundSpeed?: number  // Ground speed in knots (optional)
    heading?: number      // Track heading in degrees (optional)
    latitude?: number     // Position latitude (optional)
    longitude?: number    // Position longitude (optional)
    squawk?: string       // Transponder code (optional)
}

/** Lightweight ownership poll from plugin (assume / transfer / accept / refuse) */
export interface OwnershipUpdateMessage {
    type: 'ownershipUpdate'
    callsign: string
    controller?: string
    controllerId?: string
    handoffTargetController?: string
    handoffTargetControllerId?: string
    fpState?: number
    trackedByMe?: boolean
}

/** Fast-path CDM times from local CDM_data_*.txt (written by CDM plugin) */
export interface CdmLocalFlightUpdate {
    callsign: string
    airport?: string
    tobt?: string
    tsat?: string
    ttot?: string
    ctot?: string
    ctotReason?: string
    /** From CDM strip annotation (TOBT-SET-BY); not in vIFF depAirport. Empty string = clear. */
    tobtSetBy?: 'P' | 'A' | ''
    /** From CDM strip annotation field 0 (ASRT). Empty string = clear. */
    asrt?: string
    /** From CDM strip annotation field 1 (TSAC). Empty string = clear. */
    tsac?: string
    /** From CDM strip annotation field 8 (CTOC). Empty string = clear. */
    ctoc?: string
}

export interface CdmLocalUpdateMessage {
    type: 'cdmLocalUpdate'
    flights: CdmLocalFlightUpdate[]
}

/** Keeps local CDM prefer-TTL alive without re-applying times (avoids torn-file corruption) */
export interface CdmLocalHeartbeatMessage {
    type: 'cdmLocalHeartbeat'
}

export type PluginMessage =
    | FlightPlanDataUpdateMessage
    | ControllerAssignedDataUpdateMessage
    | FlightPlanDisconnectMessage
    | FlightStripPushedMessage
    | ControllerPositionUpdateMessage
    | ControllerDisconnectMessage
    | MyselfUpdateMessage
    | RadarTargetPositionUpdateMessage
    | OwnershipUpdateMessage
    | CdmLocalUpdateMessage
    | CdmLocalHeartbeatMessage

/**
 * Type guard for plugin messages
 */
export function isPluginMessage(data: unknown): data is PluginMessage {
    if (typeof data !== 'object' || data === null || !('type' in data)) {
        return false
    }
    const type = (data as { type: unknown }).type
    return (
        type === 'flightPlanDataUpdate' ||
        type === 'controllerAssignedDataUpdate' ||
        type === 'flightPlanDisconnect' ||
        type === 'flightPlanFlightStripPushed' ||
        type === 'controllerPositionUpdate' ||
        type === 'controllerDisconnect' ||
        type === 'myselfUpdate' ||
        type === 'radarTargetPositionUpdate' ||
        type === 'ownershipUpdate' ||
        type === 'cdmLocalUpdate' ||
        type === 'cdmLocalHeartbeat'
    )
}
