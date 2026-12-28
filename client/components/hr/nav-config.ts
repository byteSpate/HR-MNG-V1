import type { NavGroup } from "@/components/dashboard/types"

export const navGroups: NavGroup[] = [
  {
    label: "People",
    items: [
      { label: "Dashboard", href: "/hr", icon: "RiDashboardLine" },
      { label: "Employees", href: "/hr/employees", icon: "RiTeamLine" },
      { label: "Attendance", href: "/hr/attendance", icon: "RiTimeLine", children: [{ label: "Team today", href: "/hr/attendance" }, { label: "Approvals", href: "/hr/attendance/approvals" }, { label: "Monthly summary", href: "/hr/attendance/monthly" }, { label: "Holidays", href: "/hr/attendance/holidays" }, { label: "Reports", href: "/hr/attendance/reports" }] },
      { label: "Leave", href: "/hr/leave", icon: "RiCalendarEventLine" },
      { label: "KPI", href: "/hr/kpi", icon: "RiFocus3Line", children: [{ label: "Scorecards", href: "/hr/kpi" }, { label: "My KPI", href: "/hr/kpi/mine" }] },
      { label: "Assets", href: "/hr/assets", icon: "RiComputerLine", children: [{ label: "Asset list", href: "/hr/assets" }, { label: "Requests", href: "/hr/assets/requests" }, { label: "Open repairs", href: "/hr/assets/repairs" }, { label: "Unacknowledged", href: "/hr/assets/unacknowledged" }, { label: "Recoveries", href: "/hr/assets/recoveries" }, { label: "Import", href: "/hr/assets/import" }] },
    ],
  },
  {
    label: "Payroll (read)",
    items: [
      { label: "Payroll", href: "/hr/payroll", icon: "RiWallet3Line", children: [{ label: "Payroll runs", href: "/hr/payroll" }, { label: "Adjustments", href: "/hr/payroll/adjustments" }] },
      { label: "Employee expenses", href: "/hr/expenses", icon: "RiReceiptLine", children: [{ label: "All claims", href: "/hr/expenses" }, { label: "Reports", href: "/hr/expenses/reports" }] },
      { label: "Settlements", href: "/hr/settlements", icon: "RiReceiptLine" },
      { label: "Expenses", href: "/hr/costs", icon: "RiBillLine", children: [{ label: "Bills", href: "/hr/costs" }, { label: "Fixed costs", href: "/hr/costs/fixed" }] },
    ],
  },
  {
    label: "Communication",
    items: [
      { label: "Reports", href: "/hr/reports", icon: "RiBarChartLine", children: [{ label: "Employee", href: "/hr/reports" }, { label: "Attendance", href: "/hr/reports/attendance" }, { label: "Leave", href: "/hr/reports/leave" }, { label: "Payroll", href: "/hr/reports/payroll" }, { label: "Expense", href: "/hr/reports/expense" }] },
      { label: "Activity", href: "/hr/activity", icon: "RiPulseLine" },
      { label: "Announcements", href: "/hr/announcements", icon: "RiMegaphoneLine" },
      { label: "Settings", href: "/hr/settings", icon: "RiSettingsLine" },
      { label: "My Profile", href: "/hr/profile", icon: "RiUser3Line" },
    ],
  },
]
