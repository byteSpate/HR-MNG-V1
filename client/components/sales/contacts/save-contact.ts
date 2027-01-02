import type { ContactValues } from "@/components/sales/contacts/contact-form"
import { setContactStatus, setPrimaryContact, updateContact } from "@/lib/api/sales/accounts"
import type { SalesContactSummary } from "@/lib/api/types"

/** One Save for everything in the Edit window. Checked and Main contact have their own routes, and go only when they changed. */
export async function saveContact(accessToken: string, contact: Pick<SalesContactSummary, "id" | "status" | "isPrimary">, v: ContactValues) {
  await updateContact(accessToken, contact.id, {
    name: v.name,
    designation: v.designation || null,
    phone: v.phone,
    otherPhones: v.otherPhones,
    email: v.email || null,
    note: v.note || null,
    isChampion: v.isChampion,
    isEconomicBuyer: v.isEconomicBuyer,
  })
  if (v.status && v.status !== contact.status) await setContactStatus(accessToken, contact.id, { status: v.status })
  if (v.isPrimary && !contact.isPrimary) await setPrimaryContact(accessToken, contact.id)
}
