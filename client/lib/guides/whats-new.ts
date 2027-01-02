import type { PublicUser } from "@/lib/api/types"
import type { Words } from "./run"

/**
 * What is new in the app. Each person sees it once, the first time they open the app after it
 * went live. For the next news: change the items, give NEWS_ID a new name, and add that name in
 * `server/src/modules/guide/guide.steps.ts`.
 */
export const NEWS = "whats-new"
export const NEWS_ID = "2027-03"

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
  return [
    {
      id: "tasks",
      title: { en: "A simpler Tasks and Logs page", bn: "আরও সহজ Tasks and Logs" },
      text: {
        en: "Late work comes first. Press the circle to finish a task, then plan the next one. You can also edit or delete.",
        bn: "দেরি হওয়া কাজ আগে দেখাবে। শেষ হলে গোল ঘরটা চাপুন, তারপর পরেরটা ঠিক করুন। বদলানো আর মোছাও যায়।",
      },
      href: "/sales/tasks",
    },
    {
      id: "connected",
      title: { en: "Change it once, see it everywhere", bn: "একবার বদলালে সব জায়গায় বদলাবে" },
      text: {
        en: "The next step of an Opportunity is now a task too. Done in one place is done in both.",
        bn: "Opportunity-র পরের কাজ এখন Tasks-এও থাকে। এক জায়গায় শেষ করলে দুই জায়গাতেই শেষ।",
      },
      href: "/sales/opportunities",
    },
    {
      id: "new-opportunity",
      title: { en: "A better New opportunity form", bn: "আরও ভালো New opportunity ফর্ম" },
      text: {
        en: "Write what the customer needs and the next step. Networking and Software have their own questions.",
        bn: "কাস্টমারের কী দরকার আর পরের কাজ লিখুন। Networking আর Software-এর প্রশ্ন আলাদা।",
      },
      href: salesRole === "SALES_USER" ? "/sales/my-accounts" : "/sales/accounts",
    },
    {
      id: "phone",
      title: { en: "Easier on a phone", bn: "ফোনে ব্যবহার আরও সহজ" },
      text: {
        en: "Sales lists, tabs and forms now fit your phone. Press Add at the top to log your work.",
        bn: "Sales-এর তালিকা, ট্যাব আর ফর্ম এখন ফোনে ঠিকমতো আসে। কাজ লিখতে ওপরে Add চাপুন।",
      },
    },
  ]
}

/** Whether the news is out of the way: it was read, or there is none for this person. The next window waits for it. */
export function newsIsDone(user: Pick<PublicUser, "role" | "salesRole">, read: readonly string[] | undefined): boolean {
  return newsFor(user).length === 0 || !!read?.includes(NEWS_ID)
}
