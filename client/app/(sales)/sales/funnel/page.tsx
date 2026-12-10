import { Suspense } from "react"

import { FunnelPage } from "@/components/sales/funnel/funnel-page"

export default function Page() {
  // FunnelPage reads ?person= from the address, which needs a Suspense boundary.
  return (
    <Suspense>
      <FunnelPage />
    </Suspense>
  )
}
