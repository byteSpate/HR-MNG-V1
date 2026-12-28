import { ScorecardPage } from "@/components/kpi/scorecard-page"

export default async function Page({ params }: PageProps<"/hr/kpi/[id]">) {
  const { id } = await params
  return <ScorecardPage id={id} backHref="/hr/kpi" canEdit={true} />
}
