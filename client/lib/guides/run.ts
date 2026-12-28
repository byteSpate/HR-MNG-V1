/** The rules of an in-app guide, with nothing about the screen in them. */

export type GuideLanguage = "EN" | "BN"
export interface Words {
  en: string
  bn: string
}

export interface Stop {
  /** The place to light up: an element with this name in `data-guide`. */
  at: string
  say: Words
  /** What the person must do. The guide then goes on by itself, so there is no Next. */
  press?: Words
}

export interface GuideStep {
  id: string
  name: Words
  about: Words
  stops: readonly Stop[]
  /** Only explains: the lit place cannot be pressed, and a place that is not there is left out. */
  isLook?: boolean
}

export interface Guide {
  title: Words
  steps: readonly GuideStep[]
}

/** Why a step cannot be shown now, or `hide` when it does not fit this person at all. */
export type StepStates = Partial<Record<string, Words | "hide">>

export const inWords = (words: Words, language: GuideLanguage) => (language === "BN" ? words.bn : words.en)

export const digits = (n: number, language: GuideLanguage) =>
  language === "BN" ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n)

type IsThere = (at: string) => boolean

export const firstStop = (stops: readonly Stop[], isThere: IsThere) => stops.findIndex((stop) => isThere(stop.at))

/** For a guide that only explains: the next place that is on the page now, or null at the end. */
export function nextStop(stops: readonly Stop[], i: number, isThere: IsThere): number | null {
  const next = stops.findIndex((stop, at) => at > i && isThere(stop.at))
  return next < 0 ? null : next
}

/** The place before this one that is on the page now, or null at the start. */
export function backStop(stops: readonly Stop[], i: number, isThere: IsThere): number | null {
  const back = stops.findLastIndex((stop, at) => at < i && isThere(stop.at))
  return back < 0 ? null : back
}

/** After this long without its place, a window was closed. */
const CLOSED_MS = 700
/** After this long nothing will come any more. */
const GIVE_UP_MS = 15_000

/** Where the guide should be now. `missingMs` is how long the place of this stop has been gone. */
export function moveOn(stops: readonly Stop[], i: number, isThere: IsThere, missingMs: number): number | "end" {
  const next = stops[i + 1]
  if (stops[i].press && next && isThere(next.at)) return i + 1
  if (isThere(stops[i].at) || missingMs < CLOSED_MS) return i
  for (let back = i - 1; back >= 0; back--) if (isThere(stops[back].at)) return back
  return missingMs < GIVE_UP_MS ? i : "end"
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}
type Size = Pick<Box, "width" | "height">

const GAP = 12

/** Puts the words beside the place: under it, over it, right, then left. With no room, at the top. */
export function placeBox(place: Box, size: Size, screen: Size): { x: number; y: number; docked: boolean } {
  const inside = (value: number, own: number, all: number) => Math.max(GAP, Math.min(value, all - own - GAP))
  const x = inside(place.x, size.width, screen.width)
  const y = inside(place.y, size.height, screen.height)
  const under = place.y + place.height + GAP
  const over = place.y - size.height - GAP
  const right = place.x + place.width + GAP
  const left = place.x - size.width - GAP
  if (under + size.height + GAP <= screen.height) return { x, y: Math.max(GAP, under), docked: false }
  if (over >= GAP) return { x, y: Math.min(over, screen.height - size.height - GAP), docked: false }
  if (right + size.width + GAP <= screen.width) return { x: right, y, docked: false }
  if (left >= GAP) return { x: left, y, docked: false }
  return { x: Math.max(GAP, screen.width - size.width - GAP), y: GAP, docked: true }
}

export interface StepRow {
  step: GuideStep
  done: boolean
  /** The one to do now. */
  isNext: boolean
  /** Why it cannot be shown now. */
  wait: Words | null
}

export function stepRows(steps: readonly GuideStep[], marks: readonly string[], states: StepStates): StepRow[] {
  const rows = steps
    .map((step) => ({ step, done: marks.includes(step.id), state: states[step.id] }))
    .filter((row) => row.done || row.state !== "hide")
    .map(({ step, done, state }) => ({ step, done, isNext: false, wait: state === "hide" ? step.about : (state ?? null) }))
  const next = rows.find((row) => !row.done && !row.wait)
  if (next) next.isNext = true
  return rows
}
