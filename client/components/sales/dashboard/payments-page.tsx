import { PageHeader } from "@/components/dashboard/page-header"
import { PaymentsTable } from "@/components/sales/payments/payments-table"

/** Sales Admins and Super Admins only (owner, 2026-10-18). The server refuses everybody else. */
export function PaymentsPage() {
  return (
    <>
      <PageHeader kicker="Sales" title="Payments" sub="Every invoice that is not fully paid yet. Press a row to see its payments." />
      <PaymentsTable filter={{ open: true }} showAccount showOpportunity emptyText="Every approved invoice is fully paid." />
    </>
  )
}
