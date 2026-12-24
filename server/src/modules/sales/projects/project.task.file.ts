import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { parseDateOnly } from "../../../utils/dates"
import { parseSheet } from "../../../utils/import/import.parse"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { loadProjectRow } from "./project.access"
import { MAX_TASKS_AT_ONCE } from "./project.validators"

/** One row of the file, matched to this Project. An unknown name comes back as a problem to fix on screen. */
export interface TaskFileRow {
  rowNumber: number
  title: string
  dueOn: string | null
  assigneeEmployeeId: string | null
  milestoneId: string | null
  moduleId: string | null
  problems: string[]
}

/** 25/12/2026 and 2026-12-25 both mean the same day. Anything else is null. */
function readDay(text: string): string | null {
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  const iso = local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : text
  try {
    parseDateOnly(iso)
    return iso
  } catch {
    return null
  }
}

/**
 * Reads an Excel or CSV list of tasks: Task, Due date, Person, Milestone,
 * Module. Writes nothing. The page shows the rows, the person fixes them, and
 * the ordinary "add many" save checks every one again.
 */
export async function readTaskFile(
  projectId: string, file: { buffer: Buffer; originalname: string }, actor: AccessTokenPayload,
): Promise<{ rows: TaskFileRow[] }> {
  const { row } = await loadProjectRow(prisma, projectId, actor)
  const sheet = await parseSheet(file.buffer, file.originalname).catch((err: unknown) => {
    if (err instanceof AppError) throw err
    throw new AppError(400, "This file could not be read. Save it again as Excel (.xlsx) or CSV, and try once more.")
  })
  if (sheet.length === 0) throw new AppError(400, "The file has no tasks. Put one task on each row, under the headings.")
  if (!("task" in sheet[0].values)) throw new AppError(400, 'The first row must have a heading named "Task". You can also add "Due date", "Person", "Milestone" and "Module".')
  if (sheet.length > MAX_TASKS_AT_ONCE) throw new AppError(400, `The file has ${sheet.length} tasks. Add up to ${MAX_TASKS_AT_ONCE} at one time.`)

  const key = (text: string) => text.trim().toLowerCase()
  const people = new Map([
    ...row.team.map((m) => [key(m.employee.fullName), m.employeeId] as const), [key(row.manager.fullName), row.managerEmployeeId] as const,
  ])
  const milestones = new Map(row.milestones.map((m) => [key(m.title), m.id]))
  const modules = new Map(row.opportunity.lines.map((l) => [key(l.product), l.id]))

  return {
    rows: sheet.map(({ rowNumber, values }) => {
      const problems: string[] = []
      const find = (map: Map<string, string>, text: string | undefined, problem: (t: string) => string) => {
        if (!text) return null
        const id = map.get(key(text)) ?? null
        if (!id) problems.push(problem(text))
        return id
      }
      const title = (values.task ?? "").slice(0, 180)
      if (title.length < 2) problems.push("Write what needs to be done.")
      const dueText = values["due date"] ?? ""
      const dueOn = dueText ? readDay(dueText) : null
      if (dueText && !dueOn) problems.push(`"${dueText}" is not a date. Write it like 25/12/2026.`)
      return {
        rowNumber, title, dueOn, problems,
        assigneeEmployeeId: find(people, values.person, (t) => `${t} is not on this Project's team.`),
        milestoneId: find(milestones, values.milestone, (t) => `There is no milestone named "${t}".`),
        moduleId: find(modules, values.module, (t) => `There is no module named "${t}".`),
      }
    }),
  }
}
