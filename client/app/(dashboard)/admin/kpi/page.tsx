import { Suspense } from "react"

import { KpiSetupPage } from "@/components/kpi/kpi-setup-page"

export default function Page() {
  // It reads ?period= from the address, which needs a Suspense boundary.
  return (
    <Suspense>
      <KpiSetupPage base="/admin/kpi" />
    </Suspense>
  )
}
