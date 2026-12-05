/**
 * Mock plugin bootstrap for `--mock` (no EuroScope).
 *
 * Traffic is empty by default so MSI / dist builds never ship sample flights.
 * Load optional traffic from a local JSON file:
 *   --mock-file path/to/traffic.json
 *   VATEFS_MOCK_FILE=path/to/traffic.json
 *
 * File shapes (either):
 *   PluginMessage[]
 *   {
 *     messages?: PluginMessage[]
 *     backendStateUpdates?: BackendStateUpdate[]
 *     myselfUpdate?: MyselfUpdateMessage   // optional override
 *     pilotCids?: Record<string, number | string>  // mock VATCAN EVT CIDs
 *   }
 */

import fs from "fs"
import path from "path"
import type {
    PluginMessage,
    MyselfUpdateMessage,
} from "./types.js"

/** Mock myself callsign — strips with this controller are editable under --mock. */
export const MOCK_MYSELF_CALLSIGN = "ESGG_TWR"

/** Empty by default — never ship sample traffic in the installer. */
export const mockPluginMessages: PluginMessage[] = []

export interface BackendStateUpdate {
    callsign: string
    clearedToLand?: boolean
    airborne?: boolean
    /** Mock CDM TSAT (HHmm) — applied after plugin messages */
    tsat?: string
}

/** Empty by default. */
export const mockBackendStateUpdates: BackendStateUpdate[] = []

/** Minimal myself / runway seed so `--mock` works without a traffic file. */
export const mockMyselfUpdate: MyselfUpdateMessage = {
    type: "myselfUpdate",
    callsign: MOCK_MYSELF_CALLSIGN,
    name: "Mock Controller",
    frequency: 118.75,
    rating: 5,
    facility: 4,
    sector: "",
    position: "GG",
    controller: true,
    pluginVersion: "mock",
    rwyconfig: {
        ESGG: {
            "03": { arr: true, dep: true },
            "21": { arr: false, dep: false },
        },
    },
}

export interface MockTrafficFile {
    messages: PluginMessage[]
    backendStateUpdates: BackendStateUpdate[]
    myselfUpdate?: MyselfUpdateMessage
    /** callsign → CID (mock-only VATCAN EVT correlation) */
    pilotCids?: Map<string, number>
}

function isPluginMessage(value: unknown): value is PluginMessage {
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as { type?: unknown }).type === "string"
    )
}

/**
 * Read mock traffic from a JSON file (absolute or cwd-relative).
 * Throws on missing/invalid files so CLI failures are obvious.
 */
export function readMockTrafficFile(filePath: string): MockTrafficFile {
    const resolved = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(process.cwd(), filePath)
    if (!fs.existsSync(resolved)) {
        throw new Error(`Mock traffic file not found: ${resolved}`)
    }
    const raw = JSON.parse(fs.readFileSync(resolved, "utf8")) as unknown

    if (Array.isArray(raw)) {
        const messages = raw.filter(isPluginMessage)
        return { messages, backendStateUpdates: [] }
    }

    if (typeof raw !== "object" || raw === null) {
        throw new Error(`Mock traffic file must be a JSON array or object: ${resolved}`)
    }

    const obj = raw as {
        messages?: unknown
        pluginMessages?: unknown
        backendStateUpdates?: unknown
        myselfUpdate?: unknown
        pilotCids?: unknown
    }
    const list = obj.messages ?? obj.pluginMessages
    const messages = Array.isArray(list) ? list.filter(isPluginMessage) : []
    const updates = Array.isArray(obj.backendStateUpdates)
        ? (obj.backendStateUpdates as BackendStateUpdate[]).filter(
              (u) => u && typeof u.callsign === "string",
          )
        : []
    const myselfUpdate =
        obj.myselfUpdate &&
        typeof obj.myselfUpdate === "object" &&
        (obj.myselfUpdate as { type?: string }).type === "myselfUpdate"
            ? (obj.myselfUpdate as MyselfUpdateMessage)
            : undefined

    const pilotCids = new Map<string, number>()
    if (obj.pilotCids && typeof obj.pilotCids === "object" && !Array.isArray(obj.pilotCids)) {
        for (const [cs, cid] of Object.entries(obj.pilotCids as Record<string, unknown>)) {
            const key = cs.trim().toUpperCase()
            const n = typeof cid === "number" ? cid : Number(cid)
            if (key && Number.isFinite(n) && n > 0) pilotCids.set(key, n)
        }
    }

    return {
        messages,
        backendStateUpdates: updates,
        myselfUpdate,
        pilotCids: pilotCids.size > 0 ? pilotCids : undefined,
    }
}

/** Resolve `--mock-file` or `VATEFS_MOCK_FILE` (CLI wins). */
export function resolveMockTrafficPath(
    cliMockFile?: string,
): string | undefined {
    const fromCli = cliMockFile?.trim()
    if (fromCli) return fromCli
    const fromEnv = process.env.VATEFS_MOCK_FILE?.trim()
    return fromEnv || undefined
}
