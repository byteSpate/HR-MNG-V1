"use client"

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { listExpenseClaims } from "@/lib/api/expenses"
import type { ExpenseClaim } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { PageHeader } from "@/components/dashboard/page-header"
import { TONE } from "@/components/dashboard/record-kit"
import { AttendanceReports } from "@/components/attendance/report-panel"
import { ExpenseReports } from "@/components/expense/expense-report-panel"
import { EmployeeReports, LeaveReports, PayrollReports } from "@/components/reports/hr-reports"

/**
 * One place for every report.
 *
 * Replaces the old `/reports` route, which rendered the activity feed under
 * a "Reports" label — that content now has its own "Activity" tab, and this
 * is what the label always should have pointed at.
 *
 * Five modules, in the order the user asked for them: Employee, Attendance,
 * Leave, Payroll, Expense. Each section shows only for the roles its server
 * route allows, and says so plainly to everyone else. Employee, Leave and
 * Payroll share one panel (`components/reports/report-panel.tsx`).
 *
 * Accounting has no section here at all, rather than a sixth "not built"
 * row: it is seven financial statements that must balance and agree with
 * each other, deliberately tracked as its own piece of work rather than a
 * gap in this one — see the 2026-09-02 decision in the open-work spec.
 */

function Muted({ children }: { children: string }) {
  return <p className={`max-w-[64ch] text-caption leading-relaxed ${TONE.muted}`}>{children}</p>
}

/**
 * One report per page (owner, 2026-12-10). The page used to open every report
 * at once, which loaded the full claims list and a company attendance report
 * on each visit. A role sees only the reports it can download: the old page
 * showed "Not available for your role" in most sections for a manager.
 */
export type ReportSection = "employee" | "attendance" | "leave" | "payroll" | "expense"

export function reportSectionsFor(role: string | undefined): ReportSection[] {
  switch (role) {
    case "HR_ADMIN":
    case "SUPER_ADMIN":
      return ["employee", "attendance", "leave", "payroll", "expense"]
    case "FINANCE_OFFICER":
      return ["attendance", "payroll", "expense"]
    case "REPORTING_MANAGER":
      // The server limits a manager's attendance report to their own team.
      return ["attendance"]
    default:
      return []
  }
}

const REPORT_TEXT: Record<ReportSection, { title: string; sub: string }> = {
  employee: {
    title: "Employee report",
    sub: "Everyone on the staff list, by status and department. The files also hold private details.",
  },
  attendance: {
    title: "Attendance report",
    sub: "Daily, weekly, monthly or a custom range. One row for each employee, or one for each employee for each day.",
  },
  leave: {
    title: "Leave report",
    sub: "Every leave request that touches a date range, with the days inside that range.",
  },
  payroll: {
    title: "Payroll report",
    sub: "One row for each payslip in a range of months. Totals stay apart by currency.",
  },
  expense: {
    title: "Expense report",
    sub: "Claims for any date range, by person or for everyone, as a PDF or a spreadsheet.",
  },
}

export function ReportsPage({ section: asked }: { section?: ReportSection }) {
  const { accessToken, user, status } = useSession()
  const isAuthed = status === "authenticated" && !!accessToken
  const allowed = reportSectionsFor(user?.role)
  const section = asked ?? allowed[0]
  const open = !!section && allowed.includes(section)

  // Only for the person list on the Expense report.
  const claimsQuery = useQuery({
    queryKey: ["expenses", "all"],
    queryFn: () => listExpenseClaims(accessToken!),
    enabled: isAuthed && open && section === "expense",
  })

  const reviewPeople = useMemo(() => {
    const seen = new Map<string, NonNullable<ExpenseClaim["employee"]>>()
    for (const claim of claimsQuery.data ?? []) {
      if (claim.employee) seen.set(claim.employee.id, claim.employee)
    }
    return [...seen.values()].sort((a, b) => a.fullName.localeCompare(b.fullName))
  }, [claimsQuery.data])

  return (
    <div>
      <PageHeader
        kicker="Reports"
        title={open ? REPORT_TEXT[section].title : "Reports"}
        sub={open ? REPORT_TEXT[section].sub : "Set the dates, then download the report as a PDF or a spreadsheet."}
      />

      <div className="pb-10">
        {status === "authenticated" && !open ? (
          <Muted>This report is not open to your role. Choose another report in the menu.</Muted>
        ) : null}
        {open && section === "employee" ? <EmployeeReports accessToken={accessToken!} /> : null}
        {open && section === "attendance" ? <AttendanceReports accessToken={accessToken!} /> : null}
        {open && section === "leave" ? <LeaveReports accessToken={accessToken!} /> : null}
        {open && section === "payroll" ? <PayrollReports accessToken={accessToken!} /> : null}
        {open && section === "expense" ? <ExpenseReports accessToken={accessToken!} people={reviewPeople} /> : null}
      </div>
    </div>
  )
}
