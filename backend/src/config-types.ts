/**
 * Configuration type definitions for the EFS backend rules engine.
 * These types define the structure of section mapping, action, delete, and move rules.
 */

import type { EfsLayout } from "@vatefs/common"
import type { GroundState } from "./types.js"

/**
 * Controller role derived from callsign suffix
 */
export type ControllerRole = 'DEL' | 'GND' | 'TWR' | 'APP' | 'CTR'

/**
 * Default action codes for flight strips
 */
export type StripAction = 'ASSUME' | 'CTL' | 'CTO' | 'LU' | 'XFER' | 'PUSH' | 'STUP' | 'TAXI' | 'TXO' | 'TXI' | 'PARK' | 'CLNC' | 'READY' | 'GOA' | 'ROF' | 'RTO'

/**
 * Flight direction relative to our airport.
 * 'departure' = origin is our airport, destination is NOT (exclusive)
 * 'arrival' = destination is our airport, origin is NOT (exclusive)
 * 'local' = BOTH origin and destination are at our airports
 * 'cross' = NEITHER origin NOR destination is at our airports (crossing traffic)
 * 'either' = any of departure, arrival, or local (NOT cross)
 */
export type FlightDirection = 'departure' | 'arrival' | 'local' | 'cross' | 'either'

/**
 * Controller relationship for rule matching
 */
export type ControllerCondition = 'myself' | 'not_myself' | 'any'

/**
 * Section mapping rule - determines which section a flight goes into
 */
export interface SectionRule {
    /** Rule identifier for debugging */
    id: string

    /** Target section ID when rule matches (bayId is auto-resolved from layout) */
    sectionId: string

    /**
     * Rule priority - higher priority rules are evaluated first
     * Default: 0
     */
    priority?: number

    // === Conditions (all specified conditions must match) ===

    /**
     * Flight direction at our airport
     * 'departure' = origin is our airport
     * 'arrival' = destination is our airport
     * 'either' = origin OR destination is our airport
     */
    direction?: FlightDirection

    /**
     * Groundstate must be one of these values
     * Empty string '' means no groundstate set
     */
    groundstates?: GroundState[]

    /**
     * Controller relationship
     * 'myself' = flight is tracked by me
     * 'not_myself' = flight is not tracked by me (or untracked)
     * 'any' = don't check controller
     */
    controller?: ControllerCondition

    /**
     * Clearance flag must match this value
     */
    clearance?: boolean

    /**
     * VCH pending request type must be one of these (annotation 2: C/P/S/T/D).
     * Used for REQ PUSH / START sections.
     */
    vchRequests?: Array<'C' | 'P' | 'S' | 'T' | 'D'>

    /**
     * Cleared to land flag must match this value
     */
    clearedToLand?: boolean

    /**
     * Approach clearance CFL (CA / VA / OS / CAT2 / CAT3 / …) must match.
     * true = flight has an approach clearance (not a numeric level).
     */
    approachClearance?: boolean

    /**
     * Airborne flag must match this value
     */
    airborne?: boolean

    /**
     * Aircraft must be on a runway (geographically within runway surface and low altitude)
     * Checks all runways at myAirports
     */
    onRunway?: boolean

    /**
     * Maximum altitude above field elevation (in feet) for this rule to match.
     * Aircraft must be at or below this altitude relative to field elevation.
     * Requires radar position data.
     */
    maxAltitudeAboveField?: number

    /**
     * Whether the aircraft must be within (true) or outside (false) a CTR/TIZ zone.
     * Uses real boundary data from LFV (polygon + upper altitude limit).
     * If CTR data is not available, this condition fails (rule does not match),
     * allowing lower-priority fallback rules to take over.
     */
    withinCtr?: boolean

    /**
     * IFR filter: true → I/Y only; false → V/Z (and other non-IFR) only.
     * Omit to match any flight rules.
     */
    ifr?: boolean

    /**
     * Whether the flight's assigned runway is an active departure runway.
     * For departures/local on ground: checks depRwy
     * For arrivals/local airborne: checks arrRwy
     * Used to route flights to departure vs arrival runway sections.
     */
    depRunway?: boolean

    /**
     * Whether the flight's assigned runway is an active arrival runway.
     * For departures/local on ground: checks depRwy
     * For arrivals/local airborne: checks arrRwy
     * Use depRunway: false, arrRunway: false together to target a "third" runway.
     */
    arrRunway?: boolean

    /**
     * My effective roles for this flight's relevant airport must include at least one of these.
     * Effective roles reflect top-down coverage (e.g. TWR alone has [DEL, GND, TWR]).
     */
    myRole?: ControllerRole[]

    /**
     * My effective roles must NOT include any of these.
     */
    notMyRole?: ControllerRole[]

    /**
     * ESSA role-picker families that must be selected (at least one).
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    essaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * ESSA role-picker families that must NOT be selected.
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    notEssaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /** Whether the flight is on a missed approach (scratchpad MISAP_) */
    missedApproach?: boolean

    /**
     * Whether a handoff has been initiated (handoffTargetController is non-empty).
     * Used e.g. so GND keeps TWR-owned vacated arrivals in INBOUND until TWR transfers.
     */
    handoffInitiated?: boolean

    /**
     * Whether the handoff target is me (pending inbound transfer).
     * Distinct from handoffInitiated, which is true for any non-empty handoff target.
     */
    handoffToMyself?: boolean

    /**
     * Handoff target's controller role must be one of these (e.g. [TWR] for APP→TWR).
     * Fails when there is no handoff target.
     */
    handoffToRole?: ControllerRole[]

    /**
     * Maximum minutes until ETA (HHMM, midnight-wrapped) for this rule to match.
     * Used e.g. so INBOUND APP only lists arrivals within the next 15 minutes.
     * Missing/invalid ETA → rule fails (do not show without ETA).
     * Past ETAs (overdue) still match when within the wrap window.
     */
    maxEtaMinutes?: number

    /**
     * Maximum minutes until sector entry (EuroScope GetSectorEntryMinutes / TopSky ETN).
     * Match when sectorEntryMin is present and 0 <= sectorEntryMin <= N.
     * Missing ETN or -1 (never enters) → rule fails.
     */
    maxSectorEntryMinutes?: number

    /**
     * Whether this login covers the flight's airport TMA (ESE OWNER first-online).
     * Only matches when airport coverage is known.
     */
    coversTma?: boolean

    /**
     * Whether this login covers the flight's airport CTR (ESE OWNER first-online).
     */
    coversCtr?: boolean

    /**
     * None of these roles may be online covering our airports (self excluded from online list).
     * Used e.g. so a bad-FLEG CTR ARR fallback only applies when APP/CTR is not online
     * to correct the flight plan.
     */
    notOnlineRoles?: ControllerRole[]

    /**
     * When true, flight must look like an arrival despite possible bad FPL direction:
     * ARR groundstate, clearedToLand, destination at our airport (not a pure
     * departure from us), or STAR/arrRwy while not originating at our airport.
     * ALTN alone does not count (divert = ADES changed to our airport).
     */
    arrivalLike?: boolean

    /**
     * Tracking controller's role (from callsign) must be one of these.
     * E.g. ownerRole: [GND] for peer-assumed taxi on split GND boards.
     */
    ownerRole?: ControllerRole[]

    /**
     * ESSA: ≥2 distinct ESSA_*_GND logins online (including self).
     * Gates split-GND section/delete rules (assumed-only TAXIWAY, INBOUND GND-x).
     */
    essaGndSplit?: boolean

    /**
     * ESSA: this login is the next online GND hop after the tracking controller
     * (peer taxi toward us). Used for INBOUND GND on split GND boards.
     */
    nextGndHopMyself?: boolean
}

/**
 * Action rule - determines the default action for a flight strip
 */
export interface ActionRule {
    /** Rule identifier for debugging */
    id: string

    /** The action to show (e.g., "ASSUME", "CTL", "CTO") */
    action: StripAction

    /**
     * Rule priority - higher priority rules are evaluated first
     * Default: 0
     */
    priority?: number

    // === Conditions (all specified conditions must match) ===

    /** Section the strip must be in */
    sectionId?: string

    /** Flight direction at our airport */
    direction?: FlightDirection

    /** Groundstate must be one of these values */
    groundstates?: GroundState[]

    /** Controller relationship */
    controller?: ControllerCondition

    /** Clearance flag must match */
    clearance?: boolean

    /** Cleared to land flag must match */
    clearedToLand?: boolean

    /** Airborne flag must match */
    airborne?: boolean

    /**
     * Aircraft must be on a runway (geographically within runway surface and low altitude)
     */
    onRunway?: boolean

    /**
     * Whether a handoff has been initiated (handoffTargetController is non-empty)
     */
    handoffInitiated?: boolean

    /** Whether the flight's assigned runway is an active departure runway */
    depRunway?: boolean

    /** Whether the flight's assigned runway is an active arrival runway */
    arrRunway?: boolean

    /**
     * My effective roles for this flight's relevant airport must include at least one of these.
     * Effective roles reflect top-down coverage (e.g. TWR alone has [DEL, GND, TWR]).
     */
    myRole?: ControllerRole[]

    /**
     * My effective roles must NOT include any of these.
     * Use to require that a specific controller is separately online
     * (e.g. notMyRole: [GND] = GND is online, I'm not covering GND duties).
     */
    notMyRole?: ControllerRole[]

    /**
     * ESSA role-picker families that must be selected (at least one).
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    essaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * ESSA role-picker families that must NOT be selected.
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    notEssaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * The flight's next controller (from the plugin) must have one of these roles.
     * Role is derived from callsign suffix (_DEL, _GND, _TWR, _APP, _CTR).
     * Use to filter XFER actions based on who the next controller actually is
     * (e.g. nextControllerRole: [GND] ensures XFER only shows when GND is next).
     */
    nextControllerRole?: ControllerRole[]

    /** Whether the flight is on a missed approach (scratchpad MISAP_) */
    missedApproach?: boolean

    /**
     * Whether the aircraft must be within (true) or outside (false) a CTR/TIZ zone.
     * If CTR data is not available, this condition fails (rule does not match).
     */
    withinCtr?: boolean

    /**
     * Aircraft must be within this many nm of withinRangeAirports (or myAirports).
     * Fails if lat/lon missing. Used e.g. ESSA inbound ROF only inside 20 nm.
     */
    withinRangeNm?: number

    /**
     * Airports for withinRangeNm (ICAO). Default: config.myAirports.
     */
    withinRangeAirports?: string[]

    /**
     * When true: flight must be tracked by someone else who is NOT a parallel TWR
     * (same airport ICAO prefix, both TWR roles — e.g. ESSA_E_TWR vs ESSA_W_TWR).
     */
    notParallelTwrOwner?: boolean

    /**
     * Tracking controller's role (from callsign) must be one of these.
     * E.g. ownerRole: [TWR] for GND ROF of tower-owned inbound traffic.
     */
    ownerRole?: ControllerRole[]
}

/**
 * Delete rule - determines when a strip should be soft-deleted (hidden)
 */
export interface DeleteRule {
    /** Rule identifier for debugging */
    id: string

    /**
     * Rule priority - higher priority rules are evaluated first
     * Default: 0
     */
    priority?: number

    // === Conditions (all specified conditions must match) ===

    /** Flight direction at our airport */
    direction?: FlightDirection

    /** Groundstate must be one of these values */
    groundstates?: GroundState[]

    /** Controller relationship */
    controller?: ControllerCondition

    /**
     * Minimum altitude above field elevation (in feet) to trigger delete
     * Only applies when radarTargetPositionUpdate provides altitude data
     */
    minAltitudeAboveField?: number

    /**
     * With controller: not_myself — also require a real tracking owner
     * (non-empty controller). Prevents untracked airborne deps matching not_myself.
     */
    trackedByOther?: boolean

    /**
     * Delete if aircraft is outside strip visibility range:
     * beyond radarRangeNm, and (if arrival) also beyond arrivalRangeNm with ETE > arrivalEtaMinutes.
     */
    beyondRange?: boolean

    /**
     * Whether the aircraft must be within (true) or outside (false) a CTR/TIZ zone.
     * If CTR data is not available, this condition fails (rule does not match).
     */
    withinCtr?: boolean

    /** Whether the flight's assigned runway is an active departure runway */
    depRunway?: boolean

    /** My effective roles must include at least one of these */
    myRole?: ControllerRole[]

    /** My effective roles must NOT include any of these */
    notMyRole?: ControllerRole[]

    /**
     * ESSA role-picker families that must be selected (at least one).
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    essaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * ESSA role-picker families that must NOT be selected.
     * Only applies in layoutMode essaRoles; otherwise the condition fails.
     */
    notEssaFamilies?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * Tracking controller's role (from callsign) must be one of these.
     * E.g. ownerRole: [GND] when GND has assumed the aircraft.
     */
    ownerRole?: ControllerRole[]

    /** Whether the aircraft is airborne */
    airborne?: boolean

    /**
     * Geographic runway: true = still on runway; false = vacated.
     * Same semantics as section/action rules (evaluateOnRunwayCondition).
     */
    onRunway?: boolean

    /**
     * ESSA: ≥2 distinct ESSA_*_GND logins online (including self).
     */
    essaGndSplit?: boolean

    /**
     * ESSA: this login is the next online GND hop after the tracking controller.
     */
    nextGndHopMyself?: boolean
}

/**
 * Command type to send to EuroScope plugin
 */
export type EuroscopeCommand =
    | { type: 'setClearance'; value: boolean }
    | { type: 'setGroundstate'; value: GroundState }
    | { type: 'setClearedToLand'; value: boolean }
    | { type: 'setClearedForTakeoff'; value: boolean }

/**
 * Move rule - determines what command to send to EuroScope when a strip
 * is manually moved from one section to another
 */
export interface MoveRule {
    /** Rule identifier for debugging */
    id: string

    /**
     * Rule priority - higher priority rules are evaluated first
     * Default: 0
     */
    priority?: number

    // === Conditions (all specified conditions must match) ===

    /**
     * Section the strip is moving FROM — exact match.
     * Optional if fromSectionIdContains is used instead.
     */
    fromSectionId?: string

    /**
     * Matches when the from-section ID contains this substring.
     * Useful for "any runway section" rules in common config (e.g. "runway" matches
     * "runway", "arr_runway", "dep_runway", "runway_01L_19R", etc.)
     */
    fromSectionIdContains?: string

    /**
     * Section the strip is moving TO — exact match.
     * Optional if toSectionIdContains is used instead.
     */
    toSectionId?: string

    /**
     * Matches when the to-section ID contains this substring
     * (e.g. "runway" matches ESSA dynamic pair sections).
     */
    toSectionIdContains?: string

    /** Flight direction at our airport */
    direction?: FlightDirection

    /** Whether the flight's assigned runway is an active departure runway */
    depRunway?: boolean

    /** My role must be one of these for the rule to match */
    myRole?: ControllerRole[]

    // === Action to execute ===

    /** Single command to send to EuroScope plugin */
    command?: EuroscopeCommand

    /**
     * Multiple commands (e.g. undo TXO → CD ALL: clear GS + clear CLR).
     * If set, takes precedence over `command`.
     */
    commands?: EuroscopeCommand[]
}

/**
 * Static configuration for the EFS backend
 */
export interface EfsStaticConfig {
    /** ICAO codes of "my" airports - used for filtering and rules */
    myAirports: string[]

    /** My controller callsign (will be updated from myselfUpdate) */
    myCallsign?: string

    /** Whether we are logged in as a controller (false = observer mode) */
    isController?: boolean

    /** My primary frequency in MHz (e.g., 118.505) */
    myFrequency?: number

    /** My EuroScope position ID / sector indicator (e.g. "GG") */
    myPositionId?: string

    /** Radar range in nautical miles for strip filtering (default: 25) */
    radarRangeNm: number

    /**
     * Arrivals (ADES at my airport) also create/keep strips within this range (default: 100).
     * Combined with arrivalEtaMinutes (OR).
     */
    arrivalRangeNm: number

    /**
     * Arrivals also create/keep strips when EuroScope ETE (≈ minutes) is ≤ this (default: 20).
     * Combined with arrivalRangeNm (OR).
     */
    arrivalEtaMinutes: number

    /** Ground range in nautical miles - tighter range for ground-based rules (airborne=false) (default: 3) */
    groundRangeNm: number

    /** Bay/section layout configuration */
    layout: EfsLayout

    /** Lookup map: sectionId -> bayId (built from layout) */
    sectionToBay: Map<string, string>

    /** Section mapping rules - evaluated in priority order */
    sectionRules: SectionRule[]

    /** Default section for flights that don't match any rule (optional) */
    defaultSection?: string  // sectionId only, bayId is looked up

    /** Action rules - determines default action for strips */
    actionRules: ActionRule[]

    /** Delete rules - determines when strips should be soft-deleted */
    deleteRules: DeleteRule[]

    /** Move rules - determines what command to send when strip is manually moved */
    moveRules: MoveRule[]

    /** Active runways per airport, extracted from rwyconfig */
    activeRunways?: Record<string, { arr: string[]; dep: string[] }>

    /**
     * Extra ESSA runway ends assigned on flight plans (arrRwy/depRwy).
     * Used with activeRunways to decide which RWY headers to show.
     */
    essaAssignedRunways?: { arr: string[]; dep: string[] }

    /** Fingerprint of last ESSA RWY header set (skip layout churn when unchanged) */
    essaRunwayLayoutFingerprint?: string

    /** My controller role (DEL, GND, TWR, APP, CTR) derived from callsign */
    myRole?: ControllerRole

    /** Online controllers at our airports, keyed by callsign */
    onlineControllers?: Map<string, { role: ControllerRole; frequency: number; callsign: string; positionId?: string }>

    /**
     * My effective roles per airport, computed from myRole + online controllers.
     * E.g. if I'm TWR and GND is not online, effectiveRoles[ESGG] = [DEL, GND, TWR].
     * If GND logs on, effectiveRoles[ESGG] = [TWR].
     * Recomputed whenever online controllers or myRole changes.
     */
    myRolesByAirport?: Map<string, ControllerRole[]>

    /** Layout mode — multiAirport expands bayTemplate; essaRoles filters sections by ESSA positions; saabLayouts = OTHER bay profiles */
    layoutMode?: 'standard' | 'multiAirport' | 'essaRoles' | 'saabLayouts'

    /** Active OTHER bay profile id (e.g. 1rwy4) when layoutMode is saabLayouts */
    saabLayoutId?: string

    /** Built-in OTHER profiles for the Layout picker */
    saabLayouts?: Array<{ id: string; name: string; bayCount: number }>

    /** Strip chrome: saab (default) or paper (ESGG FPS). Controls print sound / manual print. */
    look?: 'saab' | 'paper' | 'std'

    /**
     * Per-section visibility families for essaRoles mode (sectionId → CD/GND/TWR).
     * Built from YAML `visibleFor` at load time.
     */
    sectionVisibleFor?: Map<string, Array<'CD' | 'GND' | 'TWR' | 'APP'>>

    /** Selected ESSA positions for layout filtering (physical roles only) */
    essaRoles?: Array<'CD' | 'GND-E' | 'GND-N' | 'GND-W' | 'TWR-E' | 'TWR-W' | 'APP'>

    /** True when essaRoles were set manually (skip auto-detect until cleared) */
    essaRolesManual?: boolean

    /**
     * Section ids currently open on the ESSA/OTHER workspace board (client-synced).
     * Used so airborne deps only auto-move to CTR DEP when that header is present.
     */
    workspaceOpenSectionIds?: Set<string>

    /** Fingerprint of last synced workspace open sections (skip reprocess when unchanged) */
    workspaceOpenSectionsFingerprint?: string

    /** ESGG covering roles (CD / GND / TWR) — what you act as */
    esggRoles?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /**
     * ESGG staffed positions for bay layout (your login + online DEL/GND/TWR).
     * KLARERING → bay5 only when GND or CD is staffed — not solo TWR covering.
     */
    esggLayoutRoles?: Array<'CD' | 'GND' | 'TWR' | 'APP'>

    /** True when esggRoles were set manually (skip auto-detect until cleared) */
    esggRolesManual?: boolean

    /**
     * Generic paper covering roles (AD / T / P) — what you act as.
     * Only used when look is std (not Landvetter CD/GND/TWR).
     */
    paperRoles?: Array<'AD' | 'T' | 'P'>

    /**
     * Generic paper staffed positions for bay layout (your login + online).
     * Sequence column splits out when P is staffed.
     */
    paperLayoutRoles?: Array<'AD' | 'T' | 'P'>

    /** Positions this airport offers (from paper-positions.yml). */
    paperAvailableRoles?: Array<'AD' | 'T' | 'P'>

    /** True when paperRoles were set manually (skip auto covering until cleared). */
    paperRolesManual?: boolean

    /**
     * Generic paper: ES/TopSky link for ASSUME / transfer.
     * Default true. Ground-state moveRules always run regardless.
     */
    paperEsLinked?: boolean

    /** Optional paper dividers currently open (e.g. pushback). */
    paperOpenSectionIds?: Set<string>

    /** Bay template for multiAirport mode (logical section ids) */
    bayTemplate?: {
        sections: Record<string, {
            title: string
            addFromTop?: boolean
            height?: number
            heightPct?: number
        }>
    }

    /** Number of visible column slots in multiAirport mode */
    columnCount?: number

    /**
     * Multi-airport: all airports being processed (may be more than visible columns).
     * When set, this is the source of truth for myAirports in multiAirport mode.
     */
    activeAirports?: string[]

    /**
     * Multi-airport: ICAO bound to each visible column slot (null = empty column).
     * Length === columnCount.
     */
    columnAirports?: (string | null)[]
}
