import { z } from "zod"

export const salesDashboardSchema = z.object({
  // A uuid, or the literal "all" for the team roll-up. Documented that way in
  // the plan, so PR D is written against it; a second spelling would be two
  // ways to say one thing.
  employeeId: z.union([z.literal("all"), z.string().uuid("Choose an employee")]).optional(),
})

/** One Overview page's share of the dashboard. */
const DASHBOARD_PARTS = ["charts", "actions", "targets", "team"] as const
export type DashboardPart = (typeof DASHBOARD_PARTS)[number]

/** `part` is what one Overview page needs. Without it the answer holds every part. */
export const salesDashboardPartSchema = salesDashboardSchema.extend({ part: z.enum(DASHBOARD_PARTS).optional() })
export type SalesDashboardInput = z.infer<typeof salesDashboardSchema>

/** The lines of "What needs doing" whose records can be listed on the page. */
const WORK_KEYS = ["closing", "tasks", "quiet", "stuck", "unverified", "meetings", "minutes"] as const
export type WorkKey = (typeof WORK_KEYS)[number]
export const salesWorkSchema = salesDashboardSchema.extend({ key: z.enum(WORK_KEYS) })
