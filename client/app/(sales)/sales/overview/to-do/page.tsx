import { ToDoPage } from "@/components/sales/dashboard/to-do-page"

export default async function Page({ searchParams }: PageProps<"/sales/overview/to-do">) {
  const { open } = await searchParams
  return <ToDoPage initialOpen={typeof open === "string" ? open : undefined} />
}
