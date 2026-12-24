import { dayText } from "@/lib/day"

/** Small rules for the Project plan and the module lists (owner, 2026-12-24). The server checks all of it again. */

const DAY_MS = 86_400_000

/** Whole days from one calendar day to another. Negative when the second is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY_MS)
}

/** "Due after its milestone (25/12/2026)", or null when the dates agree. */
export function afterMilestoneText(dueOn: string, milestone: { dueOn: string | null } | undefined): string | null {
  if (!dueOn || !milestone?.dueOn || dueOn <= milestone.dueOn.slice(0, 10)) return null
  return `Due after its milestone (${dayText(milestone.dueOn)})`
}

/** 25/12/2026 or 2026-12-25 as YYYY-MM-DD. Null when it is not a day on the calendar. */
export function readDay(text: string): string | null {
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim())
  const iso = local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : text.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const date = new Date(`${iso}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null
}

/** "- Draw", "3. Draw" and "• Draw" are all the task "Draw". "3D model" stays whole. */
const withoutBullet = (line: string) => line.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/, "").trim()
const linesOf = (text: string) => text.split(/\r?\n/).filter((l) => l.trim())

/** A pasted list, one task on each line. Copied from Excel, the second column is the date and the third the person. */
export function readTaskLines(text: string): Array<{ title: string; day: string; person: string }> {
  return linesOf(text)
    .map((line) => {
      const [title, day = "", person = ""] = line.split("\t")
      return { title: withoutBullet(title), day: day.trim(), person: person.trim() }
    })
    .filter((row) => row.title)
}

/** A pasted list of modules: "Reports | Monthly and yearly", or two columns copied from Excel. */
export function readModuleLines(text: string): Array<{ name: string; description: string | null }> {
  return linesOf(text)
    .map((line) => {
      const [name, ...rest] = line.split(/\t|\s\|\s/)
      return { name: withoutBullet(name), description: rest.join(" ").trim() || null }
    })
    .filter((row) => row.name)
}

export function moduleLinesText(modules: Array<{ name: string; description: string | null }>): string {
  // One module is one line, so a description of many lines is joined up.
  return modules.map((m) => (m.description ? `${m.name} | ${m.description.replace(/\s*\r?\n\s*/g, " ")}` : m.name)).join("\n")
}

/** The first name that is on the list two times, or already on the Opportunity. */
export function repeatedModule(names: string[], taken: string[]): string | null {
  const seen = new Set(taken.map((n) => n.trim().toLowerCase()))
  for (const name of names) {
    const key = name.trim().toLowerCase()
    if (seen.has(key)) return name
    seen.add(key)
  }
  return null
}

/** Each document once, with its newest version first and the older ones kept behind it. */
export function documentFamilies<T extends { familyId: string; version: number }>(docs: T[]): Array<{ latest: T; older: T[] }> {
  const groups = new Map<string, T[]>()
  for (const doc of docs) groups.set(doc.familyId, [...(groups.get(doc.familyId) ?? []), doc])
  return [...groups.values()].map((group) => {
    const [latest, ...older] = [...group].sort((a, b) => b.version - a.version)
    return { latest, older }
  })
}

/** Open work first, then done, then cancelled. The dates keep the order the server gave. */
export function openFirst<T extends { status: "PENDING" | "DONE" | "CANCELLED" }>(tasks: T[]): T[] {
  const rank = { PENDING: 0, DONE: 1, CANCELLED: 2 }
  return [...tasks].sort((a, b) => rank[a.status] - rank[b.status])
}
