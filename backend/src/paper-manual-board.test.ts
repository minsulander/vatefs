/**
 * Manual paper board + ES/TopSky unlink (run: npx tsx src/paper-manual-board.test.ts)
 */

import assert from "node:assert/strict"
import {
    isManualPaperBoardConfig,
    isPaperGroundStateOnly,
    isPaperRolesConfig,
    paperUnlinkedAllowsUdpType,
    setPaperEsLinked,
    staticConfig,
} from "./static-config.js"

function check(name: string, fn: () => void) {
    try {
        fn()
        console.log(`  ok  ${name}`)
    } catch (err) {
        console.error(`  FAIL  ${name}`)
        throw err
    }
}

console.log("paper-manual-board")

check("std look is a manual paper board", () => {
    assert.equal(isManualPaperBoardConfig({ look: "std" }), true)
    assert.equal(isPaperRolesConfig({ look: "std" }), true)
})

check("ESMS/ESSB AD boards are manual", () => {
    assert.equal(
        isManualPaperBoardConfig({ look: "paper", myCallsign: "ESMS_TWR", myAirports: ["ESMS"] }),
        true,
    )
    assert.equal(
        isManualPaperBoardConfig({ look: "paper", myCallsign: "ESSB_GND", myAirports: ["ESSB"] }),
        true,
    )
})

check("Landvetter paper still uses section-rule auto-move", () => {
    assert.equal(
        isManualPaperBoardConfig({ look: "paper", myCallsign: "ESGG_TWR", myAirports: ["ESGG"] }),
        false,
    )
    assert.equal(
        isPaperRolesConfig({ look: "paper", myCallsign: "ESGG_TWR", myAirports: ["ESGG"] }),
        false,
    )
})

check("unlinked paper allows only ground-state UDP writes", () => {
    assert.equal(paperUnlinkedAllowsUdpType("setGroundState"), true)
    assert.equal(paperUnlinkedAllowsUdpType("refresh"), true)
    assert.equal(paperUnlinkedAllowsUdpType("expandRoute"), true)
    assert.equal(paperUnlinkedAllowsUdpType("assume"), false)
    assert.equal(paperUnlinkedAllowsUdpType("transfer"), false)
    assert.equal(paperUnlinkedAllowsUdpType("toggleClearanceFlag"), false)
    assert.equal(paperUnlinkedAllowsUdpType("setClearedToLand"), false)
    assert.equal(paperUnlinkedAllowsUdpType("assignCfl"), false)
})

check("ESMS unlinked is ground-state only", () => {
    const prevLook = staticConfig.look
    const prevCs = staticConfig.myCallsign
    const prevAirports = staticConfig.myAirports
    const prevLinked = staticConfig.paperEsLinked
    try {
        staticConfig.look = "paper"
        staticConfig.myCallsign = "ESMS_TWR"
        staticConfig.myAirports = ["ESMS"]
        setPaperEsLinked(false)
        assert.equal(isPaperGroundStateOnly(), true)
        setPaperEsLinked(true)
        assert.equal(isPaperGroundStateOnly(), false)
    } finally {
        staticConfig.look = prevLook
        staticConfig.myCallsign = prevCs
        staticConfig.myAirports = prevAirports
        staticConfig.paperEsLinked = prevLinked
    }
})

console.log("\nall passed")
