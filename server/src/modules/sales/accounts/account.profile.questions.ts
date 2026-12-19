import { AppError } from "../../../middleware/errorHandler"

/**
 * The ready-made questions on an account's Company profile (spec 2026-09-30).
 *
 * The list lives here and nowhere else. The server sends it to the page with
 * the answers, so the wording is never copied into the client, and an answer
 * row stores only the `key`. To add a question, add it here. To reword one,
 * change its text: answers stay attached because they point at the key.
 * Never reuse a key for a different question.
 *
 * A question that is no longer asked is marked `old`, not removed (owner,
 * 2026-11-28). The page shows it, below the current questions, only on an
 * account that has a saved answer for it.
 *
 * The IT setup questions moved to the Heatmap tab (owner, 2026-10-07). Their
 * keys (servers, switches, firewall, wifi, cctv, cabling, internet, backupLine,
 * dataBackup, software) are retired: do not reuse them.
 *
 * Every word is read by people whose first language is often not English, so
 * these are short and plain (see CLAUDE.md, Easy English).
 */

export type ProfileQuestionType = "YES_NO" | "TEXT" | "NUMBER" | "CHOICE"

export const PROFILE_GROUPS = [
  { key: "common", title: "Common Question" },
  { key: "apps", title: "Software and applications" },
  { key: "offices", title: "Offices and sites" },
  { key: "buying", title: "How they buy" },
  { key: "vendors", title: "Current vendors" },
  { key: "plans", title: "Plans" },
] as const

export type ProfileGroupKey = (typeof PROFILE_GROUPS)[number]["key"]

export interface ProfileQuestion {
  key: string
  group: ProfileGroupKey
  text: string
  type: ProfileQuestionType
  /** Yes/No only: the follow-up asked when the answer is Yes. */
  detailLabel?: string
  /** Pick list only. */
  options?: readonly string[]
  /** Shown in the empty box while editing. */
  example?: string
  /** No longer asked. Shown only where it has a saved answer. */
  old?: boolean
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const

export const PROFILE_QUESTIONS: readonly ProfileQuestion[] = [
  // Common Question
  { key: "siteCount", group: "common", type: "TEXT", text: "No. of sites and where the app is hosted", example: "2 sites: 1 DC and 1 DR" },
  { key: "branchCount", group: "common", type: "TEXT", text: "No. of branches or depots", example: "3" },
  { key: "branchLink", group: "common", type: "TEXT", text: "Branch connection over the Internet or data connection", example: "Data Connections" },
  { key: "publicApps", group: "common", type: "TEXT", text: "No. of Internet-facing applications", example: "2" },
  { key: "internalApps", group: "common", type: "TEXT", text: "No. of internal applications", example: "5" },
  { key: "totalUsers", group: "common", type: "TEXT", text: "Total users", example: "2000" },
  { key: "peakUsers", group: "common", type: "TEXT", text: "No. of concurrent users during peak hours", example: "300" },
  { key: "ispCount", group: "common", type: "TEXT", text: "No. of ISPs (for Internet and for data)", example: "Internet ISP 4 and 2 Data ISP" },
  { key: "bandwidth", group: "common", type: "TEXT", text: "Amount of Internet/data bandwidth, day one and 3 years growth", example: "500 Mbps to 1 Gbps" },
  { key: "endpoints", group: "common", type: "TEXT", text: "No. of end point devices", example: "600 Desktop and 300 Laptop" },
  { key: "publishedApis", group: "common", type: "TEXT", text: "No. of published APIs", example: "10" },
  { key: "appServers", group: "common", type: "TEXT", text: "No. of servers or VMs for applications/services", example: "30 VM" },
  // Software and applications: for the application team (owner, 2026-12-19)
  { key: "softwareInUse", group: "apps", type: "TEXT", text: "Main software in use, who made it, and what is still done by hand or in Excel", example: "ERP by a local vendor. Stock count is in Excel" },
  { key: "softwareWanted", group: "apps", type: "TEXT", text: "New software or changes they want, and when", example: "Mobile app for the sales team, before June" },
  // Old questions from here down
  // Offices and sites
  { old: true, key: "branches", group: "offices", type: "YES_NO", text: "Does the company have branches?", detailLabel: "Where are they, and how many?" },
  { old: true, key: "staff", group: "offices", type: "NUMBER", text: "How many people work in the company?" },
  { old: true, key: "serverRoom", group: "offices", type: "YES_NO", text: "Is there a data centre or server room?", detailLabel: "Where is it?" },
  // How they buy
  { old: true, key: "decider", group: "buying", type: "TEXT", text: "Who decides on a purchase?" },
  { old: true, key: "approver", group: "buying", type: "TEXT", text: "Who approves the money?" },
  { old: true, key: "budgetMonth", group: "buying", type: "CHOICE", text: "When does the budget year start?", options: MONTHS },
  { old: true, key: "buyMethod", group: "buying", type: "CHOICE", text: "How does the company buy?", options: ["Tender", "Direct purchase", "Both"] },
  { old: true, key: "paymentTerms", group: "buying", type: "TEXT", text: "What are the usual payment terms?" },
  // Current vendors
  { old: true, key: "vendors", group: "vendors", type: "TEXT", text: "Which OEMs or vendors does the company use now?" },
  { old: true, key: "supportContract", group: "vendors", type: "YES_NO", text: "Is a support contract running?", detailLabel: "With whom, and when does it end?" },
  // Plans
  { old: true, key: "upgradePlanned", group: "plans", type: "YES_NO", text: "Is any upgrade or expansion planned?", detailLabel: "What, and when?" },
]

export const QUESTION_BY_KEY: Map<string, ProfileQuestion> = new Map(PROFILE_QUESTIONS.map((q) => [q.key, q]))

/**
 * Checks one answer against its question and returns what to store. The Zod
 * schema only checks the shape; what an answer may be depends on the
 * question, so it is decided here, and every refusal says what to do next.
 */
export function checkAnswer(
  q: ProfileQuestion,
  input: { answer: string; detail?: string | null },
): { answer: string; detail: string | null } {
  const answer = input.answer.trim()
  const detail = input.detail?.trim() || null
  if (answer === "") throw new AppError(400, `Write an answer for "${q.text}", or clear it.`)
  if (q.type !== "YES_NO" && detail) {
    throw new AppError(400, `"${q.text}" has no follow-up part. Put everything in the answer.`)
  }
  switch (q.type) {
    case "YES_NO":
      if (answer !== "YES" && answer !== "NO") throw new AppError(400, `Answer "${q.text}" with Yes or No.`)
      // A No has nothing to explain, so a detail sent with it is dropped.
      return { answer, detail: answer === "YES" ? detail : null }
    case "NUMBER":
      if (!/^\d{1,7}$/.test(answer)) throw new AppError(400, `"${q.text}" needs a whole number, like 25.`)
      return { answer, detail: null }
    case "CHOICE":
      if (!q.options!.includes(answer)) throw new AppError(400, `Choose one of: ${q.options!.join(", ")}. The question is "${q.text}".`)
      return { answer, detail: null }
    case "TEXT":
      return { answer, detail: null }
  }
}

/** An answer as a person reads it, for the account History. */
export function answerText(q: ProfileQuestion, answer: string, detail: string | null): string {
  if (q.type === "YES_NO") {
    if (answer === "NO") return "No"
    return detail ? `Yes, ${detail}` : "Yes"
  }
  return answer
}
