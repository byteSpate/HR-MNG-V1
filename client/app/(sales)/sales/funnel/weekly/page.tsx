import { Suspense } from "react"

import { WeeklyReportPage } from "@/components/sales/funnel/weekly-report-page"

export default function Page() {
  // WeeklyReportPage reads ?week= from the address, which needs a Suspense boundary.
  return (
    <Suspense>
      <WeeklyReportPage />
    </Suspense>
  )
}
