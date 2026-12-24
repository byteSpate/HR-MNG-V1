const MS_DAY = 86_400_000
/** A task due within three days is not late yet, but it is not comfortable either. */
const AT_RISK_DAYS = 3

/**
 * How far along a Project is (spec §2.3). Cancelled tasks are not counted at
 * all: work somebody took off the list was never part of the job. Null, not
 * zero, when there is nothing to count, so the page can say "No tasks yet"
 * instead of showing 0%.
 */
export function progressOf(tasks: Array<{ status: string }>): { done: number; total: number; percent: number } | null {
  const counted = tasks.filter((t) => t.status !== "CANCELLED")
  if (counted.length === 0) return null
  const done = counted.filter((t) => t.status === "DONE").length
  return { done, total: counted.length, percent: Math.round((done / counted.length) * 100) }
}

/**
 * Open and late work per person. Everybody on the Project is listed, including
 * somebody with nothing to do today, because "0 open" is a real answer and an
 * empty row would read as missing data.
 */
export function peopleNumbers(
  tasks: Array<{ status: string; dueOn: Date; assignedToEmployeeId: string }>,
  people: Array<{ employeeId: string; fullName: string }>,
  today: Date,
): Array<{ employeeId: string; fullName: string; open: number; late: number }> {
  return people.map((p) => {
    const mine = tasks.filter((t) => t.assignedToEmployeeId === p.employeeId && t.status === "PENDING")
    return {
      employeeId: p.employeeId, fullName: p.fullName, open: mine.length,
      late: mine.filter((t) => t.dueOn.getTime() < today.getTime()).length,
    }
  })
}

/**
 * How far each module is, from its tasks. A task counts for the module it
 * names, or else for the module of its milestone. A module with no task has no
 * number, so the page can say that instead of 0%.
 */
export function moduleProgressOf(
  tasks: Array<{ status: string; milestoneId?: string | null; opportunityLineId?: string | null }>,
  milestones: Array<{ id: string; opportunityLineId?: string | null }>,
): Map<string, { done: number; total: number; percent: number }> {
  const byMilestone = new Map(milestones.map((m) => [m.id, m.opportunityLineId ?? null]))
  const byModule = new Map<string, Array<{ status: string }>>()
  for (const task of tasks) {
    const moduleId = task.opportunityLineId ?? (task.milestoneId ? byMilestone.get(task.milestoneId) : null)
    if (!moduleId) continue
    byModule.set(moduleId, [...(byModule.get(moduleId) ?? []), task])
  }
  return new Map([...byModule].flatMap(([id, list]) => {
    const progress = progressOf(list)
    return progress ? [[id, progress] as const] : []
  }))
}

const tasksWord = (n: number) => (n === 1 ? "1 task" : `${n} tasks`)

/**
 * Why a Project is Late or At risk, in one line (owner, 2026-12-24). Uses the
 * same tests as `healthOf`, so the words always agree with the label.
 */
export function healthReasonOf(
  project: { status: string; dueOn: Date | null },
  tasks: Array<{ status: string; dueOn: Date }>,
  today: Date,
): string | null {
  const health = healthOf(project, tasks, today)
  if (health !== "LATE" && health !== "AT_RISK") return null
  const t0 = today.getTime()
  const pending = tasks.filter((t) => t.status === "PENDING")
  const late = pending.filter((t) => t.dueOn.getTime() < t0).length
  const dueToday = pending.filter((t) => t.dueOn.getTime() === t0).length
  const soon = pending.filter((t) => t.dueOn.getTime() > t0 && t.dueOn.getTime() <= t0 + AT_RISK_DAYS * MS_DAY).length
  const parts = [
    ...(late ? [`${tasksWord(late)} late`] : []),
    ...(project.dueOn && project.dueOn.getTime() < t0 ? ["our target date has passed"] : []),
    ...(dueToday ? [`${tasksWord(dueToday)} due today`] : []),
    ...(soon ? [`${tasksWord(soon)} due in the next ${AT_RISK_DAYS} days`] : []),
    ...(project.status === "NOT_STARTED" ? ["project not started"] : []),
  ]
  const text = parts.join(", ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * On track / At risk / Late (spec §2.3). Null when there is nothing honest to
 * say: a finished or cancelled Project has no health, and a Project that has
 * not started and has no work out is not behind anybody's schedule.
 */
export function healthOf(
  project: { status: string; dueOn: Date | null },
  tasks: Array<{ status: string; dueOn: Date }>,
  today: Date,
): "ON_TRACK" | "AT_RISK" | "LATE" | null {
  if (project.status === "COMPLETED" || project.status === "CANCELLED") return null
  const pending = tasks.filter((t) => t.status === "PENDING")
  if (project.status === "NOT_STARTED" && pending.length === 0) return null
  const t0 = today.getTime()
  // Late beats At risk: a Project can be both, and saying "at risk" when the
  // finish date has already gone would understate it.
  if (pending.some((t) => t.dueOn.getTime() < t0)) return "LATE"
  if (project.dueOn && project.dueOn.getTime() < t0) return "LATE"
  if (pending.some((t) => t.dueOn.getTime() <= t0 + AT_RISK_DAYS * MS_DAY)) return "AT_RISK"
  return "ON_TRACK"
}
