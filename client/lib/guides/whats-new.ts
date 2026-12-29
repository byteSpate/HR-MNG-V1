import type { PublicUser, Role } from "@/lib/api/types"
import { ROLE_ROUTES } from "@/lib/auth/role-routes"
import type { Words } from "./run"

/**
 * What is new in the app. Each person sees it once, the first time they open the app after it
 * went live. For the next news: change the items, give NEWS_ID a new name, and add that name in
 * `server/src/modules/guide/guide.steps.ts`.
 */
export const NEWS = "whats-new"
export const NEWS_ID = "2026-12"

export interface NewsItem {
  id: string
  title: Words
  text: Words
  /** The page it is about. None when it is about every page. */
  href?: string
}

export const NEWS_WORDS = {
  title: { en: "What is new", bn: "নতুন কী এসেছে" },
  about: { en: "You will see this message only once.", bn: "এই বার্তা একবারই দেখাবে।" },
  open: { en: "Open", bn: "খুলুন" },
  close: { en: "OK, got it", bn: "ঠিক আছে" },
} satisfies Record<string, Words>

const MY_KPI: Partial<Record<Role, string>> = {
  HR_ADMIN: "/hr/kpi/mine",
  FINANCE_OFFICER: "/finance/kpi",
  REPORTING_MANAGER: "/manager/kpi",
  EMPLOYEE: "/employee/kpi",
}

export function newsFor({ role, salesRole }: Pick<PublicUser, "role" | "salesRole">): NewsItem[] {
  const items: NewsItem[] = []
  if (role === "HR_ADMIN" || role === "SUPER_ADMIN") {
    items.push({
      id: "kpi-setup",
      title: { en: "KPI scorecards", bn: "KPI স্কোরকার্ড" },
      text: {
        en: "Set each person's targets, check their results every month, and save a final score.",
        bn: "প্রত্যেকের টার্গেট ঠিক করুন, প্রতি মাসে ফলাফল যাচাই করুন, আর ফাইনাল স্কোর সেভ করুন।",
      },
      href: `${ROLE_ROUTES[role]}/kpi`,
    })
  }
  if (MY_KPI[role]) {
    items.push({
      id: "kpi",
      title: { en: "My KPI", bn: "আমার KPI" },
      text: {
        en: "See your targets, your results and your marks. They show here after HR starts your scorecard.",
        bn: "নিজের টার্গেট, ফলাফল আর মার্কস দেখুন। HR আপনার স্কোরকার্ড শুরু করলে এখানে দেখা যাবে।",
      },
      href: MY_KPI[role],
    })
  }
  if (role === "REPORTING_MANAGER") {
    items.push({
      id: "team-kpi",
      title: { en: "Team KPI", bn: "টিমের KPI" },
      text: { en: "See how each person in your team is doing.", bn: "আপনার টিমের কে কেমন করছেন দেখুন।" },
      href: "/manager/kpi/team",
    })
  }
  if (role === "SUPER_ADMIN" || salesRole) {
    items.push({
      id: "sales",
      title: { en: "New Sales Overview", bn: "নতুন Sales Overview" },
      text: {
        en: "Charts show won deals against the target. Other parts now have their own pages in the menu.",
        bn: "টার্গেটের কতটা হলো, চার্টে দেখা যায়। বাকি অংশগুলো এখন মেনুতে আলাদা পেজে আছে।",
      },
      href: "/sales",
    })
  }
  items.push({
    id: "help",
    title: { en: "Help on every page", bn: "সব পেজে সাহায্য" },
    text: {
      en: "Press the ? at the top to see how a page works. It opens only when you press it.",
      bn: "কোনো পেজ কীভাবে কাজ করে জানতে ওপরের ? চাপুন। না চাপলে কিছু খুলবে না।",
    },
  })
  return items
}
