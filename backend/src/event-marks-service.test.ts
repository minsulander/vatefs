import assert from "node:assert/strict"
import {
    normalizeFssReleased,
    eventMarksFingerprint,
    fetchVatcanEvtCallsigns,
    fetchFssReneByCallsign,
    type EventMarksSnapshot,
} from "./event-marks-service.js"

assert.equal(normalizeFssReleased("Yes"), "RENE")
assert.equal(normalizeFssReleased("yes"), "RENE")
assert.equal(normalizeFssReleased("Y"), "RENE")
assert.equal(normalizeFssReleased("Pending"), "P")
assert.equal(normalizeFssReleased("PENDING"), "P")
assert.equal(normalizeFssReleased("No"), "NO_R")
assert.equal(normalizeFssReleased(""), "NO_R")
assert.equal(normalizeFssReleased(null), "NO_R")
assert.equal(normalizeFssReleased(undefined), "NO_R")

{
    const a: EventMarksSnapshot = {
        evtCallsigns: new Set(["SAS123", "BAW1"]),
        fssByCallsign: new Map([
            ["NJE221", "RENE"],
            ["FIN4HX", "P"],
        ]),
    }
    const b: EventMarksSnapshot = {
        evtCallsigns: new Set(["BAW1", "SAS123"]),
        fssByCallsign: new Map([
            ["FIN4HX", "P"],
            ["NJE221", "RENE"],
        ]),
    }
    assert.equal(eventMarksFingerprint(a), eventMarksFingerprint(b))
    const c: EventMarksSnapshot = {
        evtCallsigns: new Set(["SAS123"]),
        fssByCallsign: new Map([["NJE221", "RENE"]]),
    }
    assert.notEqual(eventMarksFingerprint(a), eventMarksFingerprint(c))
}

async function main() {
    {
        const fetchImpl = async (url: string): Promise<unknown> => {
            if (url.includes("bookings.vatcan.ca")) {
                return [
                    { cid: 1001, slot: "1200" },
                    { cid: "2002", slot: "1300" },
                    { cid: 9999, slot: "1400" },
                ]
            }
            if (url.includes("vatsim-data.json")) {
                return {
                    pilots: [
                        { callsign: "SAS100", cid: 1001 },
                        { callsign: "baw200", cid: 2002 },
                        { callsign: "NOEVT", cid: 3003 },
                    ],
                }
            }
            throw new Error(`unexpected url ${url}`)
        }
        const evt = await fetchVatcanEvtCallsigns("testCode", fetchImpl)
        assert.deepEqual([...evt].sort(), ["BAW200", "SAS100"])

        const mockMap = new Map<string, number>([
            ["SAS462", 1001],
            ["NOPE", 5555],
        ])
        const evtMock = await fetchVatcanEvtCallsigns("testCode", fetchImpl, mockMap)
        assert.ok(evtMock.has("SAS462"))
        assert.ok(evtMock.has("SAS100"))
        assert.equal(evtMock.has("NOPE"), false)
    }

    {
        const fetchImpl = async (): Promise<unknown> => [
            { callsign: "nje221", released: "Yes" },
            { callsign: "FIN4HX", released: "Pending" },
            { callsign: "ABC1", released: "No" },
            { callsign: "", released: "Yes" },
            { released: "Yes" },
        ]
        const map = await fetchFssReneByCallsign(fetchImpl)
        assert.equal(map.get("NJE221"), "RENE")
        assert.equal(map.get("FIN4HX"), "P")
        assert.equal(map.get("ABC1"), "NO_R")
        assert.equal(map.has(""), false)
    }

    console.log("event-marks-service.test.ts: ok")
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
