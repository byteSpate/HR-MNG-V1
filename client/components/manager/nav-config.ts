import type { NavGroup } from "@/components/dashboard/types"

export const navGroups: NavGroup[] = [
  {
    label: "My team",
    items: [
      { label: "Dashboard", href: "/manager", icon: "RiDashboardLine" },
      { label: "Team", href: "/manager/team", icon: "RiTeamLine" },
      { label: "Attendance", href: "/manager/attendance", icon: "RiTimeLine", children: [{ label: "My attendance", href: "/manager/attendance" }, { label: "Approvals", href: "/manager/attendance/approvals" }] },
      { label: "Leave", href: "/manager/leave", icon: "RiCalendarEventLine", children: [{ label: "My leave", href: "/manager/leave" }, { label: "My team", href: "/manager/leave/team" }] },
      { label: "KPI", href: "/manager/kpi", icon: "RiFocus3Line", children: [{ label: "My KPI", href: "/manager/kpi" }, { label: "Team KPI", href: "/manager/kpi/team" }] },
      { label: "Assets", href: "/manager/assets", icon: "RiComputerLine", children: [{ label: "My assets", href: "/manager/assets" }, { label: "My team's assets", href: "/manager/assets/team" }, { label: "Approvals", href: "/manager/assets/approvals" }] },
    ],
  },
  {
    label: "Reporting",
    items: [
      { label: "Reports", href: "/manager/reports", icon: "RiBarChartLine" },
      { label: "Activity", href: "/manager/activity", icon: "RiPulseLine" },
      { label: "Announcements", href: "/manager/announcements", icon: "RiMegaphoneLine" },
    ],
  },
  {
    // A Reporting Manager is a paid employee who may travel, so they hold a
    // payslip and expenses of their own. The matrix's âŒ for Manager on
    // Payroll means "cannot administer payroll", not "has no payslip".
    label: "Account",
    items: [
      { label: "My Profile", href: "/manager/profile", icon: "RiUser3Line" },
      { label: "Payroll", href: "/manager/payroll", icon: "RiWallet3Line" },
      { label: "Employee expenses", href: "/manager/expenses", icon: "RiReceiptLine", children: [{ label: "My claims", href: "/manager/expenses" }, { label: "Download", href: "/manager/expenses/download" }] },
    ],
  },
]
