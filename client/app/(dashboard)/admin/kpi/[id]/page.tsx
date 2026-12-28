import { ScorecardPage } from "@/components/kpi/scorecard-page"

export default async function Page({ params }: PageProps<"/admin/kpi/[id]">) {
  const { id } = await params
  return <ScorecardPage id={id} backHref="/admin/kpi" canEdit={true} />
}
