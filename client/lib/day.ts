/**
 * The one way the Sales Hub writes a day: 25/12/2026 (owner, 2026-12-24).
 */

/** A calendar day, read as written, so no time zone moves it. */
export function dayText(value: string | null, empty = "Not set"): string {
  if (!value) return empty
  const [year, month, day] = value.slice(0, 10).split("-")
  return `${day}/${month}/${year}`
}

/** The office day a moment falls on. */
export function dayOfMoment(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Dhaka" })
}
