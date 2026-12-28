/** What one person finished in the in-app guides, and the language they read them in. */

import prisma from "../../config/prisma"
import type { GuideLanguage } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { GUIDE_STEPS, HIDDEN } from "./guide.steps"

export async function myGuides(userId: string) {
  const [rows, setting] = await Promise.all([
    prisma.guideMark.findMany({ where: { userId }, select: { guide: true, step: true } }),
    prisma.guideSetting.findUnique({ where: { userId } }),
  ])
  const marks: Record<string, string[]> = {}
  for (const { guide, step } of rows) (marks[guide] ??= []).push(step)
  return { language: setting?.language ?? "EN", marks }
}

export async function addMarks(userId: string, guide: string, steps: string[]): Promise<void> {
  const known = Object.hasOwn(GUIDE_STEPS, guide) ? GUIDE_STEPS[guide] : null
  if (!known) throw new AppError(404, "We could not find this guide.")
  if (steps.some((step) => step !== HIDDEN && !known.includes(step))) {
    throw new AppError(400, "This guide has no such step. Refresh the page and try again.")
  }
  await prisma.guideMark.createMany({ data: steps.map((step) => ({ userId, guide, step })), skipDuplicates: true })
}

export async function setLanguage(userId: string, language: GuideLanguage): Promise<void> {
  await prisma.guideSetting.upsert({ where: { userId }, create: { userId, language }, update: { language } })
}
