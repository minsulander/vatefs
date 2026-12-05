/**
 * VATCAN Bookings (EVT by CID) + FSS Release Non-Event (by callsign) polling.
 * Marks are applied to SAAB strips left of HP.
 */

import type { FssReneMark } from "@vatefs/common"

const VATCAN_EVENT_URL = "https://bookings.vatcan.ca/api/event"
const VATSIM_DATA_URL = "https://data.vatsim.net/v3/vatsim-data.json"
const FSS_SLOTS_URL = "https://slot-management-server.onrender.com/api/slots"
const DEFAULT_POLL_MS = 15_000

export type EventMarksSnapshot = {
    /** Callsigns whose pilot CID is on the VATCAN event list */
    evtCallsigns: Set<string>
    /** FSS RENE mark by callsign (upper) */
    fssByCallsign: Map<string, FssReneMark>
}

export type EventMarksConfig = {
    vatcanEventCode: string
    fssReneEnabled: boolean
}

/**
 * Map FSS `released` string → strip mark.
 * Yes → RENE, Pending → P, anything else present → NO_R.
 */
export function normalizeFssReleased(released: unknown): FssReneMark {
    const raw = String(released ?? "").trim().toLowerCase()
    if (raw === "yes" || raw === "y" || raw === "true" || raw === "released") {
        return "RENE"
    }
    if (raw === "pending") {
        return "P"
    }
    return "NO_R"
}

/** Stable fingerprint for change detection. */
export function eventMarksFingerprint(snap: EventMarksSnapshot): string {
    const evt = [...snap.evtCallsigns].sort().join(",")
    const fss = [...snap.fssByCallsign.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([cs, m]) => `${cs}:${m}`)
        .join(",")
    return `evt=${evt}|fss=${fss}`
}

function normalizeCallsign(cs: string): string {
    return cs.trim().toUpperCase()
}

async function fetchJson(url: string): Promise<unknown> {
    const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${url}`)
    }
    return res.json()
}

/**
 * Build EVT callsign set: VATCAN booked CIDs ∩ (VATSIM online pilots ∪ optional mock CID map).
 */
export async function fetchVatcanEvtCallsigns(
    eventCode: string,
    fetchImpl: typeof fetchJson = fetchJson,
    mockCidByCallsign?: Map<string, number>,
): Promise<Set<string>> {
    const code = eventCode.trim()
    if (!code) return new Set()

    const [eventRaw, vatsimRaw] = await Promise.all([
        fetchImpl(`${VATCAN_EVENT_URL}/${encodeURIComponent(code)}`),
        fetchImpl(VATSIM_DATA_URL).catch(() => null),
    ])

    if (
        eventRaw &&
        typeof eventRaw === "object" &&
        !Array.isArray(eventRaw) &&
        "error" in eventRaw
    ) {
        throw new Error(String((eventRaw as { error: unknown }).error))
    }

    const bookedCids = new Set<number>()
    if (Array.isArray(eventRaw)) {
        for (const row of eventRaw) {
            if (!row || typeof row !== "object") continue
            const cid = (row as { cid?: unknown }).cid
            const n = typeof cid === "number" ? cid : Number(cid)
            if (Number.isFinite(n) && n > 0) bookedCids.add(n)
        }
    }

    const out = new Set<string>()
    const pilots =
        vatsimRaw &&
        typeof vatsimRaw === "object" &&
        Array.isArray((vatsimRaw as { pilots?: unknown }).pilots)
            ? ((vatsimRaw as { pilots: Array<{ callsign?: unknown; cid?: unknown }> }).pilots)
            : []
    for (const p of pilots) {
        const cs = typeof p.callsign === "string" ? normalizeCallsign(p.callsign) : ""
        const cid = typeof p.cid === "number" ? p.cid : Number(p.cid)
        if (!cs || !Number.isFinite(cid)) continue
        if (bookedCids.has(cid)) out.add(cs)
    }
    // --mock: correlate local strip callsigns via pilotCids without live network
    if (mockCidByCallsign) {
        for (const [cs, cid] of mockCidByCallsign) {
            if (bookedCids.has(cid)) out.add(normalizeCallsign(cs))
        }
    }
    return out
}

/** Build FSS RENE map keyed by callsign. */
export async function fetchFssReneByCallsign(
    fetchImpl: typeof fetchJson = fetchJson,
): Promise<Map<string, FssReneMark>> {
    const raw = await fetchImpl(FSS_SLOTS_URL)
    const out = new Map<string, FssReneMark>()
    if (!Array.isArray(raw)) return out
    for (const row of raw) {
        if (!row || typeof row !== "object") continue
        const cs =
            typeof (row as { callsign?: unknown }).callsign === "string"
                ? normalizeCallsign((row as { callsign: string }).callsign)
                : ""
        if (!cs) continue
        out.set(cs, normalizeFssReleased((row as { released?: unknown }).released))
    }
    return out
}

export class EventMarksService {
    private pollTimer: ReturnType<typeof setInterval> | null = null
    private config: EventMarksConfig = { vatcanEventCode: "", fssReneEnabled: false }
    private snapshot: EventMarksSnapshot = {
        evtCallsigns: new Set(),
        fssByCallsign: new Map(),
    }
    private lastFp = ""
    private onChange: (snap: EventMarksSnapshot) => void
    private pollIntervalMs: number
    private lastOk = false
    private everPolled = false
    private polling = false
    /** Optional callsign→CID for --mock VATCAN EVT (no live VATSIM pilots). */
    private mockCidByCallsign: Map<string, number> | undefined

    constructor(options: {
        onChange: (snap: EventMarksSnapshot) => void
        pollIntervalMs?: number
    }) {
        this.onChange = options.onChange
        this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS
    }

    setMockCidByCallsign(map: Map<string, number> | undefined): void {
        this.mockCidByCallsign = map
    }

    getHealth(): { ok: boolean; detail: string } {
        const active = !!(this.config.vatcanEventCode.trim() || this.config.fssReneEnabled)
        if (!active) return { ok: true, detail: "Idle" }
        if (!this.pollTimer) return { ok: false, detail: "Not started" }
        if (!this.everPolled) return { ok: false, detail: "Waiting…" }
        return this.lastOk
            ? { ok: true, detail: "Connected" }
            : { ok: false, detail: "Poll failed" }
    }

    getSnapshot(): EventMarksSnapshot {
        return this.snapshot
    }

    getVatcanEvt(callsign: string): boolean {
        return this.snapshot.evtCallsigns.has(normalizeCallsign(callsign))
    }

    getFssRene(callsign: string): FssReneMark | undefined {
        return this.snapshot.fssByCallsign.get(normalizeCallsign(callsign))
    }

    /** Update config; starts/stops poller as needed. */
    configure(next: EventMarksConfig): void {
        const code = (next.vatcanEventCode || "").trim()
        const fss = !!next.fssReneEnabled
        const prevCode = this.config.vatcanEventCode
        const prevFss = this.config.fssReneEnabled
        this.config = { vatcanEventCode: code, fssReneEnabled: fss }

        const want = !!(code || fss)
        if (!want) {
            this.stop()
            const empty: EventMarksSnapshot = {
                evtCallsigns: new Set(),
                fssByCallsign: new Map(),
            }
            this.applySnapshot(empty)
            return
        }

        if (!this.pollTimer) {
            this.start()
            return
        }
        if (code !== prevCode || fss !== prevFss) {
            void this.pollOnce()
        }
    }

    start(): void {
        if (this.pollTimer) return
        if (!this.config.vatcanEventCode.trim() && !this.config.fssReneEnabled) return
        console.log(
            `[EVENT-MARKS] Starting poller (VATCAN=${this.config.vatcanEventCode || "off"}, FSS=${this.config.fssReneEnabled ? "on" : "off"})`,
        )
        void this.pollOnce()
        this.pollTimer = setInterval(() => void this.pollOnce(), this.pollIntervalMs)
    }

    stop(): void {
        if (this.pollTimer) {
            clearInterval(this.pollTimer)
            this.pollTimer = null
            console.log("[EVENT-MARKS] Poller stopped")
        }
    }

    forcePoll(): void {
        void this.pollOnce()
    }

    private applySnapshot(next: EventMarksSnapshot): void {
        const fp = eventMarksFingerprint(next)
        this.snapshot = next
        if (fp === this.lastFp) return
        this.lastFp = fp
        this.onChange(next)
    }

    private async pollOnce(): Promise<void> {
        if (this.polling) return
        this.polling = true
        const code = this.config.vatcanEventCode.trim()
        const fssOn = this.config.fssReneEnabled
        try {
            const [evt, fss] = await Promise.all([
                code
                    ? fetchVatcanEvtCallsigns(
                          code,
                          fetchJson,
                          this.mockCidByCallsign,
                      ).catch((err) => {
                          console.warn(
                              `[EVENT-MARKS] VATCAN poll failed: ${err instanceof Error ? err.message : err}`,
                          )
                          return this.snapshot.evtCallsigns
                      })
                    : Promise.resolve(new Set<string>()),
                fssOn
                    ? fetchFssReneByCallsign().catch((err) => {
                          console.warn(
                              `[EVENT-MARKS] FSS poll failed: ${err instanceof Error ? err.message : err}`,
                          )
                          return this.snapshot.fssByCallsign
                      })
                    : Promise.resolve(new Map<string, FssReneMark>()),
            ])
            this.everPolled = true
            this.lastOk = true
            this.applySnapshot({ evtCallsigns: evt, fssByCallsign: fss })
        } catch (err) {
            this.everPolled = true
            this.lastOk = false
            console.warn(
                `[EVENT-MARKS] Poll failed: ${err instanceof Error ? err.message : err}`,
            )
        } finally {
            this.polling = false
        }
    }
}
