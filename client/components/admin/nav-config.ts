import type { NavGroup } from "@/components/dashboard/types"

export const navGroups: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/admin", icon: "RiDashboardLine" },
      { label: "Employees", href: "/admin/employees", icon: "RiTeamLine" },
      { label: "Attendance", href: "/admin/attendance", icon: "RiTimeLine", children: [{ label: "Team today", href: "/admin/attendance" }, { label: "Approvals", href: "/admin/attendance/approvals" }, { label: "Monthly summary", href: "/admin/attendance/monthly" }, { label: "Holidays", href: "/admin/attendance/holidays" }, { label: "Reports", href: "/admin/attendance/reports" }] },
      { label: "Leave", href: "/admin/leave", icon: "RiCalendarEventLine" },
      { label: "KPI", href: "/admin/kpi", icon: "RiFocus3Line" },
      { label: "Assets", href: "/admin/assets", icon: "RiComputerLine", children: [{ label: "Asset list", href: "/admin/assets" }, { label: "Requests", href: "/admin/assets/requests" }, { label: "Open repairs", href: "/admin/assets/repairs" }, { label: "Unacknowledged", href: "/admin/assets/unacknowledged" }, { label: "Recoveries", href: "/admin/assets/recoveries" }, { label: "Import", href: "/admin/assets/import" }] },
    ],
  },
  {
    label: "Payroll & finance",
    items: [
      { label: "Payroll", href: "/admin/payroll", icon: "RiWallet3Line", children: [{ label: "Payroll runs", href: "/admin/payroll" }, { label: "Adjustments", href: "/admin/payroll/adjustments" }] },
      { label: "Salary structures", href: "/admin/salary-structures", icon: "RiSettingsLine" },
      { label: "Employee expenses", href: "/admin/expenses", icon: "RiReceiptLine", children: [{ label: "All claims", href: "/admin/expenses" }, { label: "To pay back", href: "/admin/expenses/to-pay-back" }, { label: "Reports", href: "/admin/expenses/reports" }] },
      { label: "Settlements", href: "/admin/settlements", icon: "RiHandCoinLine" },
      { label: "Expenses", href: "/admin/costs", icon: "RiBillLine", children: [{ label: "Bills", href: "/admin/costs" }, { label: "Fixed costs", href: "/admin/costs/fixed" }, { label: "Import", href: "/admin/costs/import" }] },
    ],
  },
  {
    // Setup and master data: done once, or rarely. Split out of what used to
    // be one 15-item "Accounting" group (see Ledger and Statements below) —
    // matches the guide page's own "Set up" step.
    label: "Accounting",
    items: [
      { label: "Guide", href: "/admin/accounting/guide", icon: "RiQuestionLine" },
      { label: "Chart of accounts", href: "/admin/accounting/accounts", icon: "RiNodeTree" },
      { label: "Customers", href: "/admin/accounting/customers", icon: "RiUserLine" },
      { label: "Suppliers", href: "/admin/accounting/suppliers", icon: "RiTruckLine" },
      // Setup, and used rarely — last, below the things used daily.
      { label: "Years & periods", href: "/admin/accounting/periods", icon: "RiCalendarCheckLine" },
      { label: "Opening balances", href: "/admin/accounting/opening-balances", icon: "RiPlayCircleLine" },
    ],
  },
  {
    // The guide's "Post" and "Read" steps: where entries land and how
    // they're read back, one account or one book at a time.
    label: "Ledger",
    items: [
      // Pairs with Journals in the guide's own "Post" step — the map that
      // decides which account a journal line lands on.
      { label: "Posting rules", href: "/admin/posting-rules", icon: "RiSettingsLine" },
      { label: "Journals", href: "/admin/accounting/journals", icon: "RiFileList3Line" },
      { label: "General ledger", href: "/admin/accounting/ledger", icon: "RiBookOpenLine" },
      { label: "Cash book", href: "/admin/accounting/cash-book", icon: "RiCashLine" },
      { label: "Bank book", href: "/admin/accounting/bank-book", icon: "RiBankLine" },
      { label: "Trial balance", href: "/admin/accounting/trial-balance", icon: "RiScales3Line" },
    ],
  },
  {
    // All of a deal's money is on its own page; these are the ways in.
    label: "Opportunities & money",
    items: [
      { label: "Opportunities", href: "/admin/accounting/deals", icon: "RiBriefcaseLine" },
      { label: "Waiting for approval", href: "/admin/accounting/approvals", icon: "RiCheckboxCircleLine" },
      { label: "Customer ageing", href: "/admin/accounting/customer-ageing", icon: "RiTimeLine" },
      { label: "Supplier ageing", href: "/admin/accounting/supplier-ageing", icon: "RiTimeLine" },
      { label: "VAT summary", href: "/admin/accounting/vat-summary", icon: "RiPercentLine" },
    ],
  },
  {
    // The guide's "Report" step: what gets filed.
    label: "Statements",
    items: [
      { label: "Income statement", href: "/admin/statements/income-statement", icon: "RiFileChartLine" },
      { label: "Balance sheet", href: "/admin/statements/balance-sheet", icon: "RiTableLine" },
      { label: "Changes in equity", href: "/admin/statements/changes-in-equity", icon: "RiPieChartLine" },
      { label: "Cash flow", href: "/admin/statements/cash-flow", icon: "RiExchangeDollarLine" },
      { label: "Notes", href: "/admin/statements/notes", icon: "RiFileTextLine" },
      { label: "Annexure-A", href: "/admin/statements/annexure-a", icon: "RiFolderChartLine" },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Users", href: "/admin/users", icon: "RiTeamLine" },
      { label: "Reports", href: "/admin/reports", icon: "RiBarChartLine", children: [{ label: "Employee", href: "/admin/reports" }, { label: "Attendance", href: "/admin/reports/attendance" }, { label: "Leave", href: "/admin/reports/leave" }, { label: "Payroll", href: "/admin/reports/payroll" }, { label: "Expense", href: "/admin/reports/expense" }] },
      { label: "Activity", href: "/admin/activity", icon: "RiPulseLine" },
      { label: "Announcements", href: "/admin/announcements", icon: "RiMegaphoneLine" },
      { label: "Emails", href: "/admin/emails", icon: "RiMailLine" },
      { label: "Settings", href: "/admin/settings", icon: "RiSettingsLine" },
      { label: "My Profile", href: "/admin/profile", icon: "RiUser3Line" },
    ],
  },
]
