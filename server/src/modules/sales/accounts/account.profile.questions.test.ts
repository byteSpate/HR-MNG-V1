import { describe, expect, it } from "vitest"

import { AppError } from "../../../middleware/errorHandler"
import {
  answerText, checkAnswer, PROFILE_GROUPS, PROFILE_QUESTIONS, QUESTION_BY_KEY,
} from "./account.profile.questions"

const q = (key: string) => QUESTION_BY_KEY.get(key)!

describe("the ready-made questions", () => {
  it("have unique keys, and every group has at least one question", () => {
    const keys = PROFILE_QUESTIONS.map((x) => x.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const group of PROFILE_GROUPS) {
      expect(PROFILE_QUESTIONS.some((x) => x.group === group.key)).toBe(true)
    }
    for (const question of PROFILE_QUESTIONS) {
      expect(PROFILE_GROUPS.some((g) => g.key === question.group)).toBe(true)
    }
  })

  it("give every pick-list question at least two options, and only Yes/No questions a follow-up", () => {
    for (const question of PROFILE_QUESTIONS) {
      if (question.type === "CHOICE") expect(question.options!.length).toBeGreaterThanOrEqual(2)
      else expect(question.options).toBeUndefined()
      if (question.type !== "YES_NO") expect(question.detailLabel).toBeUndefined()
    }
  })

  // Owner, 2026-11-28: the "Common Question" sheet replaced the first list.
  it("asks the Common Question list, then the software questions, as text with an example each", () => {
    const asked = PROFILE_QUESTIONS.filter((x) => !x.old)
    expect(PROFILE_GROUPS[0].title).toBe("Common Question")
    expect(PROFILE_QUESTIONS.slice(0, asked.length)).toEqual(asked)
    expect(asked.map((x) => x.key)).toEqual([
      "siteCount", "branchCount", "branchLink", "publicApps", "internalApps", "totalUsers",
      "peakUsers", "ispCount", "bandwidth", "endpoints", "publishedApis", "appServers",
      "softwareInUse", "softwareWanted",
    ])
    for (const question of asked) {
      expect(question.group).toBe(question.key.startsWith("software") ? "apps" : "common")
      expect(question.type).toBe("TEXT")
      expect(question.example).toBeTruthy()
    }
  })

  it("keeps the first list as old questions, so saved answers can still be shown", () => {
    expect(PROFILE_QUESTIONS.filter((x) => x.old).map((x) => x.key)).toEqual([
      "branches", "staff", "serverRoom", "decider", "approver", "budgetMonth", "buyMethod",
      "paymentTerms", "vendors", "supportContract", "upgradePlanned",
    ])
  })

  // The IT setup questions moved to the Heatmap tab (owner, 2026-10-07).
  it("no longer ask about the IT setup", () => {
    expect(PROFILE_GROUPS.map((g) => g.title)).toEqual(["Common Question", "Software and applications", "Offices and sites", "How they buy", "Current vendors", "Plans"])
    for (const key of ["servers", "switches", "firewall", "wifi", "cctv", "cabling", "internet", "backupLine", "dataBackup", "software"]) {
      expect(QUESTION_BY_KEY.has(key)).toBe(false)
    }
  })

  it("are written without em-dashes", () => {
    for (const question of PROFILE_QUESTIONS) {
      expect(`${question.text} ${question.detailLabel ?? ""} ${(question.options ?? []).join(" ")} ${question.example ?? ""}`).not.toContain("—")
    }
  })
})

describe("checking an answer", () => {
  it("keeps the detail of a Yes and drops the detail of a No", () => {
    expect(checkAnswer(q("branches"), { answer: "YES", detail: " Chattogram " })).toEqual({ answer: "YES", detail: "Chattogram" })
    expect(checkAnswer(q("branches"), { answer: "NO", detail: "Chattogram" })).toEqual({ answer: "NO", detail: null })
    expect(checkAnswer(q("branches"), { answer: "YES", detail: "  " })).toEqual({ answer: "YES", detail: null })
  })

  it("refuses anything but YES or NO for a Yes/No question", () => {
    expect(() => checkAnswer(q("branches"), { answer: "MAYBE" })).toThrow(AppError)
    expect(() => checkAnswer(q("branches"), { answer: "MAYBE" })).toThrow(/Yes or No/)
  })

  it("takes whole numbers only", () => {
    expect(checkAnswer(q("staff"), { answer: "250" })).toEqual({ answer: "250", detail: null })
    for (const bad of ["1e5", "-3", "2.5", "twelve", "12345678"]) {
      expect(() => checkAnswer(q("staff"), { answer: bad })).toThrow(/whole number/)
    }
  })

  it("takes only the listed options for a pick list", () => {
    expect(checkAnswer(q("buyMethod"), { answer: "Tender" })).toEqual({ answer: "Tender", detail: null })
    expect(() => checkAnswer(q("buyMethod"), { answer: "Barter" })).toThrow(/Choose one of/)
  })

  it("refuses a follow-up on a question that has none", () => {
    expect(() => checkAnswer(q("staff"), { answer: "10", detail: "about" })).toThrow(/no follow-up/)
    expect(() => checkAnswer(q("decider"), { answer: "The CEO", detail: "x" })).toThrow(/no follow-up/)
  })

  it("refuses an empty answer and tells the person how to clear one", () => {
    expect(() => checkAnswer(q("decider"), { answer: "   " })).toThrow(/or clear it/)
  })
})

describe("the words for an answer", () => {
  it("reads Yes with its detail, No, or the answer itself", () => {
    expect(answerText(q("branches"), "YES", "Chattogram")).toBe("Yes, Chattogram")
    expect(answerText(q("branches"), "YES", null)).toBe("Yes")
    expect(answerText(q("branches"), "NO", null)).toBe("No")
    expect(answerText(q("staff"), "250", null)).toBe("250")
  })
})
