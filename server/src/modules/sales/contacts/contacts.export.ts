import type { NextFunction, Request, Response } from "express"

import prisma from "../../../config/prisma"
import { parseExportFormat, sendExport } from "../../../utils/export/export.respond"
import type { ExportSpec } from "../../../utils/export/export.types"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { parse } from "../heatmap/heatmap.controller"
import { CONTACT_SELECT, contactsOrderBy, contactsWhere } from "./contacts.service"
import { listContactsQuerySchema, type ListContactsQuery } from "./contacts.validators"

/** The same words the Contacts page uses for a contact's status. */
const STATUS_WORD: Record<string, string> = {
  UNVERIFIED: "Unverified", VERIFIED: "Verified", UNREACHABLE: "Unreachable", INVALID: "Invalid",
}

const ROLE_WORD = { CHAMPION: "Champion", ECONOMIC_BUYER: "Economic Buyer" } as const

/** The Contacts page as a file: the same search and sort, every page. */
export async function buildContactsExportSpec(query: ListContactsQuery, actor: AccessTokenPayload): Promise<ExportSpec> {
  const account = query.accountId
    ? await prisma.salesAccount.findFirst({ where: { id: query.accountId }, select: { name: true } })
    : null
  const rows = await prisma.salesContact.findMany({
    where: await contactsWhere(query, actor),
    orderBy: contactsOrderBy(query.sort, query.dir),
    select: CONTACT_SELECT,
  })
  return {
    title: "Contacts",
    filterNote:
      [
        query.q ? `Search: ${query.q}` : null,
        query.industry ? `Industry: ${query.industry}` : null,
        query.status ? `Status: ${STATUS_WORD[query.status]}` : null,
        query.role ? `Role: ${ROLE_WORD[query.role]}` : null,
        account ? `Account: ${account.name}` : null,
      ]
        .filter(Boolean)
        .join(". ") || undefined,
    columns: [
      { header: "Name", type: "text", inPdf: true },
      { header: "Job title", type: "text", inPdf: true },
      { header: "Role", type: "text", inPdf: true },
      { header: "Phone", type: "text", inPdf: true },
      { header: "Email", type: "text", inPdf: true },
      { header: "Account", type: "text", inPdf: true },
      { header: "Industry", type: "text", inPdf: true },
      { header: "Status", type: "text", inPdf: true },
    ],
    rows: rows.map((r) => [r.name, r.designation,
      [r.isChampion && ROLE_WORD.CHAMPION, r.isEconomicBuyer && ROLE_WORD.ECONOMIC_BUYER].filter(Boolean).join(", ") || null, [r.phone, ...r.otherPhones].filter(Boolean).join(", ") || null, r.email, r.salesAccount.name, r.salesAccount.industry, STATUS_WORD[r.status] ?? r.status]),
  }
}

export async function exportContactsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const format = parseExportFormat(req.query.format)
    const query = parse(listContactsQuerySchema, req.query)
    await sendExport({
      res, spec: await buildContactsExportSpec(query, req.user!), format, baseName: "contacts",
      actor: req.user!, list: "SALES_CONTACTS", filter: { q: query.q ?? null, industry: query.industry ?? null, status: query.status ?? null, role: query.role ?? null, accountId: query.accountId ?? null },
    })
  } catch (err) {
    next(err)
  }
}
