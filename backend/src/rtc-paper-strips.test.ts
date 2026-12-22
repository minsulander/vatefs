/**
 * RTC paper-strip behaviour: keep strips, multi regenerate, bare dual guard, dep delete.
 * Run: npx tsx src/rtc-paper-strips.test.ts
 */
import assert from "node:assert/strict"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { loadAirports } from "./airport-data.js"
import { loadConfig } from "./config-loader.js"
import { loadRunways } from "./runway-data.js"
import {
    applyConfig,
    setActiveAirports,
    setMyAirports,
    setMyCallsign,
    setMyRole,
    staticConfig,
} from "./static-config.js"
import { shouldDeleteFlight } from "./rules-engine.js"
import { flightStore } from "./flightStore.js"
import { stripIdForAirport } from "./multi-airport.js"
import type { Flight } from "./types.js"
import { store } from "./store.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, "../../data")

function check(name: string, fn: () => void) {
    try {
        fn()
        console.log(`  ok  ${name}`)
    } catch (e) {
        console.error(`  FAIL  ${name}`)
        throw e
    }
}

loadAirports(path.join(dataDir, "airports.csv"))
loadRunways(path.join(dataDir, "runways.csv"))

function loadRtc() {
    applyConfig(loadConfig(path.join(dataDir, "config/multiairport.yml")))
    setMyCallsign("ESSR_CTR")
    setMyRole("CTR")
    setActiveAirports(["ESNX", "ESPA"])
    setMyAirports(["ESNX", "ESPA"])
    staticConfig.columnAirports = ["ESNX", "ESPA", null, null]
    flightStore.clear()
}

console.log("rtc-paper-strips")

check("RTC keep-strips: disconnect does not soft-delete", () => {
    loadRtc()
    const callsign = "SAS7024"
    const flight: Flight = {
        callsign,
        origin: "ESSA",
        destination: "ESNX",
        aircraftType: "A320",
        airborne: true,
        groundstate: "ARR",
        controller: "ESSR_CTR",
        latitude: 65.4,
        longitude: 21.9,
        currentAltitude: 3000,
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    ;(flightStore as unknown as { flights: Map<string, Flight> }).flights.set(callsign, flight)
    const stripId = stripIdForAirport(callsign, "ESNX")
    flightStore.setStripAssignment(stripId, {
        bayId: "bay1",
        sectionId: "bay1_arr",
        position: 0,
        bottom: false,
    })

    const result = flightStore.processMessage({ type: "flightPlanDisconnect", callsign })
    assert.equal(result.softDeleted, undefined)
    assert.ok(flightStore.getStripAssignment(stripId), "assignment kept after disconnect")
    assert.equal(
        (flightStore as unknown as { flights: Map<string, Flight> }).flights.has(callsign),
        true,
        "flight kept on paper/RTC board",
    )
})

check("RTC keep-strips: delete_dep_high_transferred does not trash", () => {
    loadRtc()
    const callsign = "CFG932A"
    const flight: Flight = {
        callsign,
        origin: "ESNX",
        destination: "EDDM",
        aircraftType: "A320",
        airborne: true,
        groundstate: "DEPA",
        controller: "ESOS_YK_CTR",
        latitude: 65.4,
        longitude: 21.9,
        currentAltitude: 5000,
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    ;(flightStore as unknown as { flights: Map<string, Flight> }).flights.set(callsign, flight)
    const stripId = stripIdForAirport(callsign, "ESNX")
    flightStore.setStripAssignment(stripId, {
        bayId: "bay1",
        sectionId: "bay1_tma",
        position: 0,
        bottom: false,
    })

    const result = flightStore.processMessage({
        type: "radarTargetPositionUpdate",
        callsign,
        altitude: 5000,
        groundSpeed: 220,
        latitude: 65.5,
        longitude: 22.0,
    })
    assert.notEqual(result.softDeleted, true)
    assert.ok(flightStore.getStripAssignment(stripId))
})

check("delete_dep_high_transferred requires altitude + trackedByOther", () => {
    loadRtc()
    const base: Flight = {
        callsign: "TSTDEP",
        origin: "ESNX",
        destination: "ESSA",
        airborne: true,
        groundstate: "DEPA",
        currentAltitude: 1500,
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    // Low + other owner → no delete (altitude gate)
    assert.equal(
        shouldDeleteFlight(
            { ...base, controller: "ESOS_YK_CTR", currentAltitude: 1500 },
            staticConfig,
        ).shouldDelete,
        false,
    )
    // High but untracked → no delete (trackedByOther)
    assert.equal(
        shouldDeleteFlight(
            { ...base, controller: undefined, currentAltitude: 5000 },
            staticConfig,
        ).shouldDelete,
        false,
    )
    // High + other owner → would match rule (keep-strips still blocks auto-trash in store)
    const hit = shouldDeleteFlight(
        { ...base, controller: "ESOS_YK_CTR", currentAltitude: 5000 },
        staticConfig,
    )
    assert.equal(hit.shouldDelete, true)
    assert.equal(hit.ruleId, "delete_dep_high_transferred")
})

check("regenerateStrips updates all CS@ICAO assignments", () => {
    loadRtc()
    const callsign = "QQE984"
    const flight: Flight = {
        callsign,
        origin: "ESNX",
        destination: "ESPA",
        aircraftType: "B738",
        ctot: "1810",
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    ;(flightStore as unknown as { flights: Map<string, Flight> }).flights.set(callsign, flight)
    const idNx = stripIdForAirport(callsign, "ESNX")
    const idPa = stripIdForAirport(callsign, "ESPA")
    flightStore.setStripAssignment(idNx, {
        bayId: "bay1",
        sectionId: "bay1_dep",
        position: 0,
        bottom: false,
    })
    flightStore.setStripAssignment(idPa, {
        bayId: "bay2",
        sectionId: "bay2_arr",
        position: 0,
        bottom: false,
    })

    flight.ctot = "1825"
    flight.flightRules = "I"
    const strips = flightStore.regenerateStrips(callsign)
    assert.equal(strips.length, 2)
    assert.deepEqual(
        strips.map((s) => s.id).sort(),
        [idNx, idPa].sort(),
    )
    // CTOT is shown on IFR departure face (ESNX origin), not arrival
    const dep = strips.find((s) => s.id === idNx)
    assert.equal(dep?.ctot, "1825")
})

check("manual delete of one strip does not cascade to sibling", () => {
    loadRtc()
    store.loadMockData(false)
    // loadMockData clears flightStore — re-seed RTC airports after clear
    setActiveAirports(["ESNX", "ESPA"])
    setMyAirports(["ESNX", "ESPA"])
    staticConfig.columnAirports = ["ESNX", "ESPA", null, null]
    const callsign = "PVG3290"
    const flight: Flight = {
        callsign,
        origin: "ESSA",
        destination: "ESPA",
        aircraftType: "A320",
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    ;(flightStore as unknown as { flights: Map<string, Flight> }).flights.set(callsign, flight)
    const idPa = stripIdForAirport(callsign, "ESPA")
    const idBare = callsign
    flightStore.setStripAssignment(idPa, {
        bayId: "bay2",
        sectionId: "bay2_arr",
        position: 0,
        bottom: false,
    })
    flightStore.setStripAssignment(idBare, {
        bayId: "bay2",
        sectionId: "bay2_arr",
        position: 1,
        bottom: false,
    })

    const stripPa = flightStore.regenerateStrip(idPa)
    assert.ok(stripPa)
    // Bare orphan beside @ICAO (spawn/print bug shape) — force into bay store
    const stripBare = { ...stripPa!, id: idBare, airport: undefined, syncKey: idBare }
    store.updateStripFromFlight(stripPa!)
    store.updateStripFromFlight(stripBare)

    assert.ok(store.manualDeleteStrip(idBare))
    assert.equal(flight.manuallyDeleted, undefined)
    assert.ok(flightStore.getStripAssignment(idPa))
    assert.equal(flightStore.isStripManuallyDeleted(idBare), true)
    assert.equal(store.getStrip(idPa)?.id, idPa)
})

check("ARR no_section hold keeps existing assignment", () => {
    loadRtc()
    const callsign = "SASARR"
    const flight: Flight = {
        callsign,
        origin: "ESSA",
        destination: "ESNX",
        aircraftType: "A320",
        airborne: true,
        groundstate: "ARR",
        // Owned by someone else, ETN missing → inbound rules miss; keep holds
        controller: "ESOS_N_CTR",
        sectorEntryMin: 40,
        latitude: 65.4,
        longitude: 21.9,
        currentAltitude: 4000,
        firstSeen: Date.now(),
        lastUpdate: Date.now(),
    }
    ;(flightStore as unknown as { flights: Map<string, Flight> }).flights.set(callsign, flight)
    const stripId = stripIdForAirport(callsign, "ESNX")
    flightStore.setStripAssignment(stripId, {
        bayId: "bay1",
        sectionId: "bay1_arr",
        position: 0,
        bottom: false,
    })

    const result = flightStore.processMessage({
        type: "radarTargetPositionUpdate",
        callsign,
        altitude: 4000,
        groundSpeed: 250,
        latitude: 65.4,
        longitude: 21.9,
    })
    assert.notEqual(result.softDeleted, true)
    assert.equal(flightStore.getStripAssignment(stripId)?.sectionId, "bay1_arr")
})

console.log("rtc-paper-strips: ok")
