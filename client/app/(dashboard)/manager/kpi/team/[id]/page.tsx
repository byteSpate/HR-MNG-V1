import { ScorecardPage } from "@/components/kpi/scorecard-page"

export default async function Page({ params }: PageProps<"/manager/kpi/team/[id]">) {
  const { id } = await params
  return <ScorecardPage id={id} backHref="/manager/kpi/team" canEdit={false} />
}
