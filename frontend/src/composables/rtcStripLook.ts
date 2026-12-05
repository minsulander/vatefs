/**
 * RTC column strip chrome.
 * Any airport can switch SAAB ↔ paper. IRL strip mode (airport-strip-mode.xlsx)
 * only sets the default preference: E-strip → SAAB, Paper/Mix → paper.
 * Paper on ESGG is the ESGG AD strip; paper elsewhere is the generic T strip.
 */
import { ref } from 'vue'

export type RtcStripChoice = 'saab' | 'paper'

/**
 * IRL "E-strip" airports from data/airport-strip-mode.xlsx.
 * Only affects default preference — never locks the Catalog choice.
 */
const IRL_DEFAULT_SAAB = new Set([
  'ESKS',
  'ESNN',
  'ESNO',
  'ESNQ',
  'ESNU',
  'ESNZ',
  'ESSA',
  'ESSL',
])

const STORAGE_KEY = 'vatefs.rtcStripLook'

/** User overrides from the IRL default (sparse). */
const choiceByAirport = ref<Record<string, RtcStripChoice>>({})

/** IRL preference only — Paper/Mix/unknown → paper; E-strip → SAAB. */
function defaultChoice(icao: string): RtcStripChoice {
  return IRL_DEFAULT_SAAB.has(icao) ? 'saab' : 'paper'
}

function loadChoices() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const next: Record<string, RtcStripChoice> = {}
    for (const [key, value] of Object.entries(parsed)) {
      const icao = key.toUpperCase()
      if (!/^[A-Z]{4}$/.test(icao)) continue
      if (value === 'saab' || value === 'paper') next[icao] = value
    }
    choiceByAirport.value = next
  } catch {
    choiceByAirport.value = {}
  }
}

loadChoices()

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choiceByAirport.value))
  } catch {
    /* private mode */
  }
}

export function rtcStripChoiceAvailable(icao: string | null | undefined): boolean {
  return !!(icao || '').trim()
}

/** Selected look for an airport column. */
export function rtcStripChoice(icao: string | null | undefined): RtcStripChoice {
  const code = (icao || '').toUpperCase()
  if (!code) return 'saab'
  return choiceByAirport.value[code] ?? defaultChoice(code)
}

export function setRtcStripChoice(icao: string | null | undefined, choice: RtcStripChoice) {
  const code = (icao || '').toUpperCase()
  if (!code) return
  const next = { ...choiceByAirport.value }
  if (choice === defaultChoice(code)) delete next[code]
  else next[code] = choice
  choiceByAirport.value = next
  persist()
}

/** Chrome for one RTC column. Empty when the column has no airport. */
export function rtcColumnStripKind(
  icao: string | null | undefined,
): 'saab' | 'paper' | 'std' {
  const code = (icao || '').toUpperCase()
  if (!code) return 'saab'
  if (rtcStripChoice(code) === 'saab') return 'saab'
  return code === 'ESGG' ? 'paper' : 'std'
}
