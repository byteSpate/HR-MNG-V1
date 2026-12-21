export function applicationTab(tab: string | null) {
  if (tab === "products") return "scope"
  if (tab === "tasks") return "plan"
  if (tab === "details" || tab === "status") return "overview"
  return tab
}
