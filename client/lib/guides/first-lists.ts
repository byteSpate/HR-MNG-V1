import { pageGuideOf, type PageGuideId } from "./pages"
import type { Words } from "./run"

/**
 * The first pages a new person should see, on the first page of each role. Few on purpose:
 * every other page explains itself when the person opens it.
 */
interface FirstList {
  title: Words
  /** The start of the addresses of this role. */
  root: string
  pages: readonly PageGuideId[]
}

const title: Words = { en: "The first pages to see", bn: "আগে যে পেজগুলো দেখবেন" }

export const FIRST_LISTS = {
  "first-employee": { title, root: "/employee", pages: ["attendance-me", "leave-me", "expenses-me", "payslips-me", "profile"] },
  "first-manager": { title, root: "/manager", pages: ["attendance-me", "attendance-approvals", "leave-team", "team", "profile"] },
  "first-hr": { title, root: "/hr", pages: ["employees", "attendance-today", "attendance-approvals", "leave-decide", "announcements"] },
  "first-finance": { title, root: "/finance", pages: ["payroll-runs", "expenses-review", "costs", "acc-deals", "journals"] },
  "first-admin": { title, root: "/admin", pages: ["users", "employees", "payroll-runs", "acc-approvals", "settings"] },
  "first-sales": {
    title: { en: "How the Sales Overview works", bn: "Sales Overview কীভাবে কাজ করে" },
    root: "/sales",
    pages: ["sales-summary", "sales-todo", "sales-targets", "sales-team", "sales-heatmap", "sales-payments"],
  },
} satisfies Record<string, FirstList>

export type FirstListId = keyof typeof FIRST_LISTS

/** The pages of a list, each with its address for this role. */
export function listPages(id: FirstListId): { id: PageGuideId; href: string }[] {
  const { root, pages } = FIRST_LISTS[id]
  return pages.map((page) => ({
    id: page,
    href: pageGuideOf(page).paths.find((path) => path === root || path.startsWith(`${root}/`))!,
  }))
}
