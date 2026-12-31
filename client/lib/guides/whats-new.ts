import type { PublicUser } from "@/lib/api/types"
import type { Words } from "./run"

/**
 * What is new in the app. Each person sees it once, the first time they open the app after it
 * went live. For the next news: change the items, give NEWS_ID a new name, and add that name in
 * `server/src/modules/guide/guide.steps.ts`.
 */
export const NEWS = "whats-new"
export const NEWS_ID = "2027-02"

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
  if (role !== "SUPER_ADMIN" && !salesRole) return []
  const isLead = role === "SUPER_ADMIN" || salesRole === "SALES_ADMIN" || salesRole === "SALES_MANAGER"
  return [
    {
      id: "accounts",
      title: { en: "See which accounts need you", bn: "কোন account-এ কাজ দরকার, দেখুন" },
      text: {
        en: "Your account list now shows open deals, last activity and next meeting. Press a heading to sort.",
        bn: "Account তালিকায় এখন চলমান ডিল, শেষ কাজ আর পরের মিটিং দেখা যায়। সাজাতে কলামের নামে চাপুন।",
      },
      // A seller's own accounts carry these numbers. A manager sees them for every account.
      href: isLead ? "/sales/accounts" : "/sales/my-accounts",
    },
    {
      id: "challenges",
      title: { en: "Write the customer's challenges", bn: "কাস্টমারের সমস্যা লিখে রাখুন" },
      text: {
        en: "Open an account and press Add a challenge. Then start an Opportunity to solve it.",
        bn: "একটা account খুলে Add a challenge চাপুন। তারপর সেটা সমাধানের জন্য একটা Opportunity শুরু করুন।",
      },
      href: isLead ? "/sales/accounts" : "/sales/my-accounts",
    },
    {
      id: "forecast",
      title: { en: "A clearer Opportunities list", bn: "আরও পরিষ্কার Opportunity তালিকা" },
      text: {
        en: "See the forecast in one bar. Find late next steps and stuck deals with one press.",
        bn: "এক বারেই পুরো forecast দেখুন। দেরি হওয়া কাজ আর আটকে থাকা ডিল এক চাপে খুঁজুন।",
      },
      href: "/sales/opportunities",
    },
    {
      id: "opportunity",
      title: { en: "The next step is always on top", bn: "পরের কাজ এখন সবার উপরে" },
      text: {
        en: "Open a deal to see its next step first. Press Mark done, then add the next one.",
        bn: "ডিল খুললেই পরের কাজটা আগে দেখবেন। শেষ হলে Mark done চাপুন, তারপর নতুনটা লিখুন।",
      },
      href: "/sales/opportunities",
    },
  ]
}

/** Whether the news is out of the way: it was read, or there is none for this person. The next window waits for it. */
export function newsIsDone(user: Pick<PublicUser, "role" | "salesRole">, read: readonly string[] | undefined): boolean {
  return newsFor(user).length === 0 || !!read?.includes(NEWS_ID)
}
