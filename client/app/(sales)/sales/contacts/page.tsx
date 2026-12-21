import { ContactsPage } from "@/components/sales/contacts/contacts-page"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ accountId?: string; contact?: string }>
}) {
  const { accountId = "", contact = "" } = await searchParams
  return <ContactsPage accountId={accountId} contactId={contact} />
}
