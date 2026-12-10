import { AccountsPage, type AccountRoleFilter } from "@/components/sales/accounts/accounts-page"

export default async function Page({ searchParams }: PageProps<"/sales/my-accounts">) {
  const query = await searchParams
  const role: AccountRoleFilter = query.role === "owner" || query.role === "collaborator" ? query.role : "all"
  return <AccountsPage scope="mine" filters={{ unverified: query.unverified === "true", role }} />
}
