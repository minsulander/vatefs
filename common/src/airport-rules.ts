/**
 * EFS-wide airport-specific operational rules (departure coordination, etc.).
 * Sibling to auto-direct LOP DCT/FPR rules — shared by frontend and backend.
 */

import { isIfrSidEligible } from "./sid-format.js"
import { isThickAtypBorderAircraftType } from "./wake-highlight.js"

export type EssaHeavyPreferredDepRwyInput = {
    adep?: string | null
    aircraftType?: string | null
    /** Active ESSA arrival runways from ES rwyconfig */
    activeArr?: readonly string[] | null
    /** Active ESSA departure runways from ES rwyconfig */
    activeDep?: readonly string[] | null
    /** Current FPL/ES departure runway (if any) */
    currentDepRwy?: string | null
}

/**
 * ESSA heavy take-off RWY (wingspan >65 m): 01L / 19R.
 * Any active 01 (ARR or DEP) → 01L; else any active 19 → 19R.
 * Returns the preferred DEP RWY when a change is warranted, else undefined.
 *
 * Intended for the auto-LOP / clearance-prep path (not a disconnected picker).
 */
export function resolveEssaHeavyPreferredDepRwy(
    input: EssaHeavyPreferredDepRwyInput,
): string | undefined {
    const adep = (input.adep || "").trim().toUpperCase()
    if (adep !== "ESSA") return undefined
    if (!isThickAtypBorderAircraftType(input.aircraftType)) return undefined

    const all = [...(input.activeArr ?? []), ...(input.activeDep ?? [])].map((r) =>
        r.trim().toUpperCase(),
    )
    const prefer = all.some((r) => r.startsWith("01"))
        ? "01L"
        : all.some((r) => r.startsWith("19"))
          ? "19R"
          : undefined
    if (!prefer) return undefined

    const cur = (input.currentDepRwy || "").trim().toUpperCase()
    if (cur === prefer) return undefined
    // Only auto-assign when unset or still on the parallel / non-heavy side
    if (cur && cur !== "01R" && cur !== "19L" && cur !== "08" && cur !== "26") {
        return undefined
    }
    return prefer
}

export type EssaActiveDepRwyCorrectionInput = {
    adep?: string | null
    /** Current ES/FPL departure runway */
    currentDepRwy?: string | null
    /** Active ESSA departure runways from ES rwyconfig */
    activeDep?: readonly string[] | null
}

/**
 * ESSA IFR DEP whose ES/FPL depRwy is not an active departure runway (e.g. 01L while
 * config is DEP 19R). Returns the active DEP RWY to assign, else undefined (no change).
 *
 * Only corrects 01/19 and 08/26 pairs — FATO (07/25) and unknown runways are left alone.
 * Preference: same physical pair (01L→19R), then same parallel side (01R→19L), then
 * the first active DEP in the same runway family (01/19 or 08/26).
 */
export function resolveEssaActiveDepRwyCorrection(
    input: EssaActiveDepRwyCorrectionInput,
): string | undefined {
    if ((input.adep || "").trim().toUpperCase() !== "ESSA") return undefined
    const norm = (r: string) => r.toUpperCase().replace(/[^0-9LRC]/g, "")
    const cur = norm(input.currentDepRwy || "")
    if (!cur) return undefined
    const active = (input.activeDep ?? []).map(norm).filter(Boolean)
    if (active.length === 0) return undefined
    if (active.includes(cur)) return undefined

    const family = (r: string): "N" | "X" | undefined => {
        if (r.startsWith("01") || r.startsWith("19")) return "N"
        if (r === "08" || r === "26") return "X"
        return undefined
    }
    const curFamily = family(cur)
    if (!curFamily) return undefined

    // Opposite end of the same physical runway
    const opposite: Record<string, string> = {
        "01L": "19R",
        "19R": "01L",
        "01R": "19L",
        "19L": "01R",
        "08": "26",
        "26": "08",
    }
    const opp = opposite[cur]
    if (opp && active.includes(opp)) return opp

    // Same family, prefer the same parallel side letter (L/R) as current
    const sameFamily = active.filter((r) => family(r) === curFamily)
    if (sameFamily.length === 0) return undefined
    const side = cur.slice(-1)
    return sameFamily.find((r) => r.endsWith(side)) ?? sameFamily[0]
}

/**
 * ICAOs where IFR DEPs need Departure Coordination (coo checkmark / strip ann 6 DepC).
 * ESNU is included; exempt TMA exits suppress the requirement (see below).
 */
const NEEDS_COORDINATION = new Set([
    "ESCF",
    "ESCM",
    "ESGJ",
    "ESGT",
    "ESIA",
    "ESIB",
    "ESKM",
    "ESKN",
    "ESKS",
    "ESMK",
    "ESMQ",
    "ESMS",
    "ESMT",
    "ESMX",
    "ESND",
    "ESNG",
    "ESNL",
    "ESNN",
    "ESNO",
    "ESNQ",
    "ESNS",
    "ESNU",
    "ESNV",
    "ESNX",
    "ESNZ",
    "ESOE",
    "ESOH",
    "ESOK",
    "ESOW",
    "ESPE",
    "ESSB",
    "ESSD",
    "ESSL",
    "ESSP",
    "ESST",
    "ESSU",
    "ESTA",
    "ESTL",
    "ESUP",
    "ESUT",
])

/**
 * Per-airport TMA exits that do NOT need EST.
 * ESNU LOP §3.1: traffic via TMA exit ↑FL90 need not be coordinated.
 * ESSB / ESMS: no exit exemptions — all IFR DEPs need EST.
 */
const NEEDS_COORDINATION_EXITS: Readonly<Record<string, ReadonlySet<string>>> = {
    ESNU: new Set(["SOPLI", "GADDE", "DEDIT", "TINDO"]),
}

/**
 * True when IFR DEP from `adep` needs Departure Coordination (coo / DepC field).
 * For ESNU: false when `tmaExit` is one of the exempt TMA exits.
 */
export function requiresAccCoordination(
    adep: string | undefined | null,
    tmaExit?: string | undefined | null,
): boolean {
    if (!adep) return false
    const icao = adep.trim().toUpperCase()
    if (!NEEDS_COORDINATION.has(icao)) return false

    const exempt = NEEDS_COORDINATION_EXITS[icao]
    if (!exempt) return true

    const exit = (tmaExit || "").trim().toUpperCase()
    if (exit && exempt.has(exit)) return false
    return true
}

/**
 * Typ 1 TWR/APP — TopSky-linked (live ES ASSR / AllocateSSR / ETA).
 * RTC ASSR Simulation hides ASSR and ETA on *all* strips at Swedish towers
 * that are *not* in this set (DEP/ARR/local keyed off the tower ICAO).
 *
 * a–j: Bromma, Kiruna, Luleå, Ronneby, Sturup, Såtenäs, Umeå, Visby,
 *      Östersund. Plus ESSA/ESGG. (ÖKC ESCF/ESSL/ESSP are not Typ 1.)
 */
const TYPE1_TOPSKY_SSR_AIRPORTS = new Set([
    "ESDF",
    "ESGG",
    "ESIB",
    "ESMS",
    "ESNQ",
    "ESNU",
    "ESNZ",
    "ESPA",
    "ESSA",
    "ESSB",
    "ESSV",
])

/** True for Typ 1 / TopSky-linked ATS (live ES ASSR / ETA — not RTC SSR simulation). */
export function isType1AtsAirport(icao: string | null | undefined): boolean {
    if (!icao) return false
    return TYPE1_TOPSKY_SSR_AIRPORTS.has(icao.trim().toUpperCase())
}

/**
 * Paper/std print freeze: Typ 1 towers keep live ES ASSR + ETA (no reprint needed).
 * SAAB digital (`look: saab`) does not use print freeze.
 */
export function shouldKeepLivePrintAssrEta(
    look: string | undefined,
    opts: {
        stripType?: string | null
        adep?: string | null
        ades?: string | null
        airport?: string | null
    },
): boolean {
    if (look !== "std" && look !== "paper") return false
    const kind = (opts.stripType || "").toLowerCase()
    const tower =
        kind === "arrival" ? (opts.ades ?? opts.adep) : opts.adep || opts.airport
    return isType1AtsAirport(tower)
}

export type SsrCoordinationOpts = {
    /** Arrival → ADES is the tower; DEP/local → ADEP. */
    stripType?: string | null
    /** Destination ICAO — used when stripType is arrival. */
    ades?: string | null
}

/**
 * True when the tower airport needs verbal-ACC SSR/ETA simulation (hide live
 * ES ASSR until override; ETA stays blank while simulation is on).
 * Applies to all strip types at non–Typ 1 Swedish towers.
 * ARR keys off ADES; DEP/local/other key off ADEP. Non-ES never hides.
 */
export function requiresSsrCoordination(
    adep: string | undefined | null,
    opts?: SsrCoordinationOpts,
): boolean {
    const kind = (opts?.stripType || "").toLowerCase()
    const raw = kind === "arrival" ? (opts?.ades ?? adep) : adep
    if (!raw) return false
    const icao = raw.trim().toUpperCase()
    if (!icao.startsWith("ES")) return false
    if (isType1AtsAirport(icao)) return false
    return true
}

/**
 * ESMS IRL special DEP coordination (TWR ↔ ACC):
 * TWR sends pink XFL **1000** → ACC counters **4000** → TWR Accept sets DepC.
 *
 * Eligible only for SIDs with published initial climb / XFL **4000 ft** on the
 * strip's dep runway (RWY 17/35 RNAV SIDs to TMA exits). Other SIDs / RWYs stay
 * manual (verbal beyond pink; long-press DepC).
 *
 * AIP AD 2 ESMS RNAV SIDs (BABSI/DISGO/EKRAL/ERNOV/NEXIL/SALLO/TELMO):
 * - RWY 17 → letter K (G for BABSI/ERNOV when EKCH 30)
 * - RWY 35 → letter L (H for DISGO/SALLO when EKCH 30)
 * Initial climb published **4000 FT**. Cross-runway 11/29 and non-matching
 * letters are not auto-coord.
 */
export const ESMS_AUTO_COORD_INIT_XFL_FT = 1000
export const ESMS_AUTO_COORD_REPLY_XFL_FT = 4000

/** TMA exits whose RWY 17/35 RNAV SIDs publish climb to 4000 ft. */
export const ESMS_AUTO_COORD_EXITS = [
    "BABSI",
    "DISGO",
    "EKRAL",
    "ERNOV",
    "NEXIL",
    "SALLO",
    "TELMO",
] as const

/** Normalize ESMS instrument dep runway to 17 / 35 (else undefined). */
export function normalizeEsmsAutoCoordRwy(
    runway: string | undefined | null,
): "17" | "35" | undefined {
    if (!runway) return undefined
    const d = String(runway)
        .trim()
        .toUpperCase()
        .replace(/^[A-Z]+/, "")
        .replace(/[LRC]$/, "")
    const n = parseInt(d, 10)
    if (n === 17) return "17"
    if (n === 35) return "35"
    return undefined
}

/**
 * True when ADEP=ESMS and SID is a published-to-4000 RNAV SID for depRwy 17/35.
 * Does not check flight rules — callers should also require IFR I/Y DEP.
 */
export function isEsmsAutoCoordSid(
    adep: string | undefined | null,
    sid: string | undefined | null,
    depRwy: string | undefined | null,
): boolean {
    if ((adep || "").trim().toUpperCase() !== "ESMS") return false
    const rwy = normalizeEsmsAutoCoordRwy(depRwy)
    if (!rwy) return false
    const raw = (sid || "").trim().toUpperCase().replace(/\s+/g, "")
    if (!raw) return false

    const exit = ESMS_AUTO_COORD_EXITS.find((ex) => raw.startsWith(ex))
    if (!exit) return false
    const rest = raw.slice(exit.length)
    // e.g. 2K, 3G — one or more digits + single letter
    const m = rest.match(/^(\d+)([A-Z])$/)
    if (!m) return false
    const letter = m[2]!
    if (rwy === "17") return letter === "K" || letter === "G"
    return letter === "L" || letter === "H"
}

/** ACC counter-proposal level that completes the ESMS auto handshake (4000 ft). */
export function isEsmsAutoCoordReplyAltitude(
    altitudeFeet: number | undefined | null,
): boolean {
    return (
        typeof altitudeFeet === "number" &&
        Number.isFinite(altitudeFeet) &&
        Math.round(altitudeFeet) === ESMS_AUTO_COORD_REPLY_XFL_FT
    )
}

/** Preferred ESSA APP/DEP sector (Appendix A) — SID black box when east. */
export type EssaAppDepNextSector = "DEP-W" | "DEP-E" | "ARR-W" | "ARR-E"

/**
 * ESSA: black SID box when preferred next sector is DEP-E or ARR-E
 * (all eastbound / east-delivery departures — not only TOVRI/BABAP 19R MDI).
 */
export function needsEssaEastSidBox(
    appDepNextSector: EssaAppDepNextSector | string | null | undefined,
): boolean {
    const s = (appDepNextSector || "").trim().toUpperCase()
    return s === "DEP-E" || s === "ARR-E"
}

/** @deprecated Use needsEssaEastSidBox(appDepNextSector) — kept for older call sites. */
export type EssaMdi2MinSidBoxInput = {
    adep?: string | null
    depRwy?: string | null
    displaySid?: string | null
    stripType?: string | null
    flightRules?: string | null
    /** Preferred Appendix A sector when known (preferred over SID heuristics). */
    appDepNextSector?: EssaAppDepNextSector | string | null
}

/** @deprecated Prefer strip.appDepNextSector + needsEssaEastSidBox. */
export function sidMatchesEssaMdi2MinExit(sid: string | undefined | null): boolean {
    const raw = (sid || "").trim().toUpperCase().replace(/\s+/g, "")
    if (!raw) return false
    for (const exit of ["TOVRI", "BABAP"] as const) {
        if (raw === exit) return true
        if (raw.startsWith(exit) && /^[0-9]/.test(raw.slice(exit.length))) return true
        if (raw === `VE${exit}`) return true
        if (raw.endsWith(`VE${exit}`)) return true
        if (
            raw.endsWith(`·${exit}`) ||
            raw.endsWith(`•${exit}`) ||
            raw.endsWith(`*${exit}`)
        ) {
            return true
        }
    }
    return false
}

/** @deprecated Prefer strip.appDepNextSector + needsEssaEastSidBox. */
export function needsEssaMdi2MinSidBox(input: EssaMdi2MinSidBoxInput): boolean {
    if (input.appDepNextSector != null && input.appDepNextSector !== "") {
        return needsEssaEastSidBox(input.appDepNextSector)
    }
    // Legacy heuristic (19R TOVRI/BABAP) when sector not provided
    const adep = (input.adep || "").trim().toUpperCase()
    if (adep !== "ESSA") return false
    const t = (input.stripType || "").toLowerCase()
    if (t !== "departure" && t !== "local") return false
    if (!isIfrSidEligible(input.flightRules)) return false
    const rwy = (input.depRwy || "").trim().toUpperCase().replace(/[^0-9LRC]/g, "")
    if (rwy !== "19R") return false
    return sidMatchesEssaMdi2MinExit(input.displaySid)
}
