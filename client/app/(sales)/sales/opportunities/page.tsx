import { Suspense } from "react"

import { OpportunitiesPage } from "@/components/sales/opportunities/opportunities-page"

/** The filters live in the page address and are read in the browser. */
export default function Page() {
  return (
    <Suspense>
      <OpportunitiesPage />
    </Suspense>
  )
}
