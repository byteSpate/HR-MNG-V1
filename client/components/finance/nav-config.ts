import type { NavGroup } from "@/components/dashboard/types"

export const navGroups: NavGroup[] = [
  {
    label: "Finance",
    items: [
      { label: "Dashboard", href: "/finance", icon: "RiDashboardLine" },
      { label: "Payroll", href: "/finance/payroll", icon: "RiWallet3Line", children: [{ label: "Payroll runs", href: "/finance/payroll" }, { label: "Adjustments", href: "/finance/payroll/adjustments" }] },
      // Finance authors the pay bands; HR assigns people to them. Sits above
      // Expenses because no run can process until one exists.
      { label: "Salary structures", href: "/finance/salary-structures", icon: "RiSettingsLine" },
      { label: "Employee expenses", href: "/finance/expenses", icon: "RiReceiptLine", children: [{ label: "All claims", href: "/finance/expenses" }, { label: "To pay back", href: "/finance/expenses/to-pay-back" }, { label: "Reports", href: "/finance/expenses/reports" }] },
      { label: "Settlements", href: "/finance/settlements", icon: "RiHandCoinLine" },
      { label: "Expenses", href: "/finance/costs", icon: "RiBillLine", children: [{ label: "Bills", href: "/finance/costs" }, { label: "Fixed costs", href: "/finance/costs/fixed" }, { label: "Import", href: "/finance/costs/import" }] },
      { label: "Assets", href: "/finance/assets", icon: "RiComputerLine" },
      { label: "Depreciation", href: "/finance/depreciation", icon: "RiCalculatorLine" },
      { label: "Asset value", href: "/finance/assets/value", icon: "RiPieChartLine" },
      // Finance is a publisher server-side, so without this entry the
      // permission would exist and be unreachable from the UI.
      { label: "Announcements", href: "/finance/announcements", icon: "RiMegaphoneLine" },
    ],
  },
  {
    // Setup and master data: done once, or rarely. Split out of what used to
    // be one 15-item "Accounting" group (see Ledger and Statements below) —
    // matches the guide page's own "Set up" step.
    label: "Accounting",
    items: [
      { label: "Guide", href: "/finance/accounting/guide", icon: "RiQuestionLine" },
      { label: "Chart of accounts", href: "/finance/accounting/accounts", icon: "RiNodeTree" },
      { label: "Customers", href: "/finance/accounting/customers", icon: "RiUserLine" },
      { label: "Suppliers", href: "/finance/accounting/suppliers", icon: "RiTruckLine" },
      // Setup, and used rarely — last, below the things used daily.
      { label: "Years & periods", href: "/finance/accounting/periods", icon: "RiCalendarCheckLine" },
      { label: "Opening balances", href: "/finance/accounting/opening-balances", icon: "RiPlayCircleLine" },
    ],
  },
  {
    // The guide's "Post" and "Read" steps: where entries land and how
    // they're read back, one account or one book at a time.
    label: "Ledger",
    items: [
      // Pairs with Journals in the guide's own "Post" step — the map that
      // decides which account a journal line lands on.
      { label: "Posting rules", href: "/finance/posting-rules", icon: "RiSettingsLine" },
      { label: "Journals", href: "/finance/accounting/journals", icon: "RiFileList3Line" },
      { label: "General ledger", href: "/finance/accounting/ledger", icon: "RiBookOpenLine" },
      { label: "Cash book", href: "/finance/accounting/cash-book", icon: "RiCashLine" },
      { label: "Bank book", href: "/finance/accounting/bank-book", icon: "RiBankLine" },
      { label: "Trial balance", href: "/finance/accounting/trial-balance", icon: "RiScales3Line" },
    ],
  },
  {
    // All of a deal's money is on its own page; these are the ways in.
    label: "Opportunities & money",
    items: [
      { label: "Opportunities", href: "/finance/accounting/deals", icon: "RiBriefcaseLine" },
      { label: "Waiting for approval", href: "/finance/accounting/approvals", icon: "RiCheckboxCircleLine" },
      { label: "Customer ageing", href: "/finance/accounting/customer-ageing", icon: "RiTimeLine" },
      { label: "Supplier ageing", href: "/finance/accounting/supplier-ageing", icon: "RiTimeLine" },
      { label: "VAT summary", href: "/finance/accounting/vat-summary", icon: "RiPercentLine" },
    ],
  },
  {
    // The guide's "Report" step: what gets filed.
    label: "Statements",
    items: [
      { label: "Income statement", href: "/finance/statements/income-statement", icon: "RiFileChartLine" },
      { label: "Balance sheet", href: "/finance/statements/balance-sheet", icon: "RiTableLine" },
      { label: "Changes in equity", href: "/finance/statements/changes-in-equity", icon: "RiPieChartLine" },
      { label: "Cash flow", href: "/finance/statements/cash-flow", icon: "RiExchangeDollarLine" },
      { label: "Notes", href: "/finance/statements/notes", icon: "RiFileTextLine" },
      { label: "Annexure-A", href: "/finance/statements/annexure-a", icon: "RiFolderChartLine" },
    ],
  },
  {
    label: "Reference (read)",
    items: [
      { label: "Employees", href: "/finance/employees", icon: "RiTeamLine" },
      { label: "Attendance", href: "/finance/attendance", icon: "RiTimeLine", children: [{ label: "Monthly summary", href: "/finance/attendance" }, { label: "Reports", href: "/finance/attendance/reports" }] },
      { label: "Leave", href: "/finance/leave", icon: "RiCalendarEventLine" },
      { label: "Reports", href: "/finance/reports", icon: "RiBarChartLine", children: [{ label: "Attendance", href: "/finance/reports" }, { label: "Payroll", href: "/finance/reports/payroll" }, { label: "Expense", href: "/finance/reports/expense" }] },
      { label: "Activity", href: "/finance/activity", icon: "RiPulseLine" },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Settings", href: "/finance/settings", icon: "RiSettingsLine" },
      { label: "My KPI", href: "/finance/kpi", icon: "RiFocus3Line" },
      { label: "My Profile", href: "/finance/profile", icon: "RiUser3Line" },
    ],
  },
]
