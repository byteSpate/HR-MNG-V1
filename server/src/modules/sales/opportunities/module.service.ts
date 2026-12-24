import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { isSalesAdmin, requireOpportunityAccess } from "../sales.access"
import type { ModuleTemplateSummary } from "../sales.types"
import type { AddModulesBody, ModuleTemplateBody } from "./opportunity.validators"
import { lockOpportunity } from "./quote.write"

/**
 * Many modules in one save, and saved sets of them (owner, 2026-12-24). A
 * template holds names and what each module covers. It holds no prices: a
 * price belongs to one customer's deal.
 */

const same = (name: string) => name.trim().toLowerCase()

function requireNoRepeats(names: string[], taken: Set<string> = new Set()): void {
  const seen = new Set<string>()
  for (const name of names) {
    if (taken.has(same(name))) throw new AppError(400, `${name} is already on this Opportunity. Take it off the list. Nothing was added.`)
    if (seen.has(same(name))) throw new AppError(400, `${name} is on the list two times. Take one off.`)
    seen.add(same(name))
  }
}

export async function addModules(opportunityId: string, body: AddModulesBody, actor: AccessTokenPayload): Promise<{ added: number }> {
  return prisma.$transaction(async (tx) => {
    // Held to the end, so two saves of the same list cannot both pass the check.
    await lockOpportunity(tx, opportunityId)
    const { track } = await requireOpportunityAccess(opportunityId, actor, tx as unknown as typeof prisma)
    if (track !== "SOFTWARE_DEVELOPMENT") throw new AppError(400, "Only a Software Opportunity has modules.")
    const lines = await tx.opportunityLine.findMany({ where: { opportunityId }, select: { product: true, order: true } })
    requireNoRepeats(body.modules.map((m) => m.name), new Set(lines.map((l) => same(l.product))))
    const first = Math.max(-1, ...lines.map((l) => l.order)) + 1
    await tx.opportunityLine.createMany({
      data: body.modules.map((m, i) => ({ opportunityId, product: m.name, description: m.description || null, order: first + i })),
    })
    await tx.opportunity.update({ where: { id: opportunityId }, data: { lastActivityAt: new Date() } })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: opportunityId, action: "UPDATE", changedBy: actor.sub,
      after: { modulesAdded: body.modules.map((m) => m.name) }, note: "Modules added",
    })
    return { added: body.modules.length }
  })
}

const INCLUDE = { items: { orderBy: { order: "asc" as const } } }
type Row = { id: string; name: string; createdBy: string; items: Array<{ name: string; description: string | null }> }

const present = (row: Row, actor: AccessTokenPayload): ModuleTemplateSummary => ({
  id: row.id, name: row.name, canManage: row.createdBy === actor.sub || isSalesAdmin(actor),
  modules: row.items.map((i) => ({ name: i.name, description: i.description })),
})
const itemsOf = (body: ModuleTemplateBody) => body.modules.map((m, order) => ({ name: m.name, description: m.description || null, order }))

export async function listModuleTemplates(actor: AccessTokenPayload): Promise<ModuleTemplateSummary[]> {
  const rows = await prisma.moduleTemplate.findMany({ include: INCLUDE, orderBy: { name: "asc" } })
  return rows.map((r) => present(r, actor))
}

async function nameTaken<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (err) {
    if ((err as { code?: string } | null)?.code === "P2002") throw new AppError(409, "There is already a template with this name. Choose another name.")
    throw err
  }
}

export async function saveModuleTemplate(body: ModuleTemplateBody, actor: AccessTokenPayload): Promise<ModuleTemplateSummary> {
  requireNoRepeats(body.modules.map((m) => m.name))
  return nameTaken(async () => present(
    await prisma.moduleTemplate.create({ data: { name: body.name, createdBy: actor.sub, items: { create: itemsOf(body) } }, include: INCLUDE }), actor,
  ))
}

async function requireMine(id: string, actor: AccessTokenPayload) {
  const row = await prisma.moduleTemplate.findUnique({ where: { id } })
  if (!row) throw new AppError(404, "That template does not exist any more.")
  if (row.createdBy !== actor.sub && !isSalesAdmin(actor)) {
    throw new AppError(403, "Only the person who made this template, or a Sales Admin, can change or delete it.")
  }
}

export async function updateModuleTemplate(id: string, body: ModuleTemplateBody, actor: AccessTokenPayload): Promise<ModuleTemplateSummary> {
  await requireMine(id, actor)
  requireNoRepeats(body.modules.map((m) => m.name))
  return nameTaken(async () => present(
    await prisma.moduleTemplate.update({ where: { id }, data: { name: body.name, items: { deleteMany: {}, create: itemsOf(body) } }, include: INCLUDE }), actor,
  ))
}

/** Opportunities that used it keep their modules: a template is copied, never linked. */
export async function deleteModuleTemplate(id: string, actor: AccessTokenPayload): Promise<void> {
  await requireMine(id, actor)
  await prisma.moduleTemplate.delete({ where: { id } })
}
