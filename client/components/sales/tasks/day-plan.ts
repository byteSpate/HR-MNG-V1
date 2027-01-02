import { addDays, weekStartOf } from "./logs-days"

export { addDays }

/** The day plan on the Tasks tab (owner, 2027-01-02): what is late, then today, this week, and later. */
export type DayGroup = "late" | "today" | "week" | "later"

const ORDER: DayGroup[] = ["late", "today", "week", "later"]
export const DAY_GROUP_LABEL: Record<DayGroup, string> = { late: "Late", today: "Today", week: "This week", later: "Later" }

/** The week is the team's: Sunday to Friday, and a Saturday opens the next one. */
export function dayGroupOf(dueOn: string, today: string): DayGroup {
  if (dueOn < today) return "late"
  if (dueOn === today) return "today"
  return weekStartOf(dueOn) === weekStartOf(today) ? "week" : "later"
}

export function groupTasks<T extends { dueOn: string }>(tasks: T[], today: string): { key: DayGroup; tasks: T[] }[] {
  const sorted = [...tasks].sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  return ORDER.map((key) => ({ key, tasks: sorted.filter((t) => dayGroupOf(t.dueOn, today) === key) }))
}

export interface PersonLoad {
  id: string
  name: string
  late: number
  open: number
}

/** Who needs help first: the most late at the top. */
export function lateByPerson(tasks: { dueOn: string; assignedToEmployeeId: string; assignedToName: string }[], today: string): PersonLoad[] {
  const people = new Map<string, PersonLoad>()
  for (const t of tasks) {
    const person = people.get(t.assignedToEmployeeId) ?? { id: t.assignedToEmployeeId, name: t.assignedToName, late: 0, open: 0 }
    person.open += 1
    if (t.dueOn < today) person.late += 1
    people.set(person.id, person)
  }
  return [...people.values()].sort((a, b) => b.late - a.late || a.name.localeCompare(b.name))
}

const DAY = 86_400_000
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** "2 days late", "Today", "Tomorrow", or the day itself. */
export function dueWords(dueOn: string, today: string): string {
  const days = daysBetween(today, dueOn)
  if (days < 0) return days === -1 ? "1 day late" : `${-days} days late`
  if (days === 0) return "Today"
  if (days === 1) return "Tomorrow"
  return new Date(`${dueOn}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(dueOn.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "UTC" })
}
