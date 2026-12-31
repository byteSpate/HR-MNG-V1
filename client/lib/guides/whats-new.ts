import type { PublicUser } from "@/lib/api/types"
import { ROLE_ROUTES } from "@/lib/auth/role-routes"
import type { Words } from "./run"

/**
 * What is new in the app. Each person sees it once, the first time they open the app after it
 * went live. For the next news: change the items, give NEWS_ID a new name, and add that name in
 * `server/src/modules/guide/guide.steps.ts`.
 */
export const NEWS = "whats-new"
export const NEWS_ID = "2027-01"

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

export function newsFor({ role, salesRole }: Pick<PublicUser, "role" | "salesRole">): NewsItem[] {
  const items: NewsItem[] = []
  if (role === "HR_ADMIN" || role === "SUPER_ADMIN") {
    items.push({
      id: "sales-team",
      title: { en: "App team and Network team", bn: "App team আর Network team" },
      text: {
        en: "Pick each seller's Sales team on their employee page. It decides whose deals they see.",
        bn: "প্রত্যেক সেলারের Sales team তার এমপ্লয়ি পেজে ঠিক করুন। কে কোন ডিল দেখবেন, তা এতে ঠিক হয়।",
      },
      href: `${ROLE_ROUTES[role]}/employees`,
    })
  }
  if (role !== "SUPER_ADMIN" && !salesRole) return items
  items.push(
    {
      id: "funnel",
      title: { en: "A cleaner Funnel", bn: "আরও পরিষ্কার Funnel" },
      text: {
        en: "It shows only ongoing deals of your own team. Won and lost deals leave it.",
        bn: "এখন শুধু নিজের টিমের চলমান ডিল দেখায়। জেতা বা হারা ডিল আর থাকে না।",
      },
      href: "/sales/funnel",
    },
    {
      id: "stages",
      title: { en: "Fix a wrong stage", bn: "ভুল stage ঠিক করুন" },
      text: {
        en: "Open a deal and find Stage dates and links. Press the three dots beside the wrong stage.",
        bn: "ডিল খুলে Stage dates and links দেখুন। ভুল stage-এর পাশে তিন ডট চাপুন।",
      },
      href: "/sales/opportunities",
    },
    {
      id: "won",
      title: { en: "Won Projects in two parts", bn: "দুই ভাগে Won Projects" },
      text: {
        en: "Development is for the app team. Deployment is for the network team.",
        bn: "Development হলো app team-এর কাজ। Deployment হলো network team-এর কাজ।",
      },
      href: "/sales/projects",
    }
  )
  if (role === "SUPER_ADMIN" || salesRole === "SALES_ADMIN" || salesRole === "SALES_MANAGER") {
    items.push({
      id: "weekly",
      title: { en: "Weekly funnel report", bn: "সাপ্তাহিক funnel রিপোর্ট" },
      text: {
        en: "See what each seller did from Sunday to Thursday. Admins also get it by email on Thursday evening.",
        bn: "রবি থেকে বৃহস্পতি কে কী করেছেন দেখুন। বৃহস্পতিবার সন্ধ্যায় অ্যাডমিনরা ইমেইলেও পাবেন।",
      },
      href: "/sales/funnel/weekly",
    })
  }
  return items
}
