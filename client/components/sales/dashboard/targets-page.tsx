"use client"

import { useState } from "react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import { PartState, PersonPicker, useOverviewPart, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { QuarterTable } from "@/components/sales/dashboard/quarter-table"
import { TargetEditor } from "@/components/sales/dashboard/target-editor"
import { Button } from "@/components/ui/button"
import { FILL } from "@/lib/design/fills"

export function TargetsPage() {
  const { isAdmin, canSetTarget } = useOverviewScope()
  const query = useOverviewPart("targets")
  const { data } = query
  const [isOpen, setIsOpen] = useState(false)
  // Hidden from a Sales User, not disabled: nobody sets their own target.
  const canSetThis = canSetTarget && !!data?.employeeId && (isAdmin || data.scope === "employee")
  return (
    <>
      <PageHeader
        kicker={data ? `Sales · ${data.calendarYear}` : "Sales"}
        title="Targets"
        sub={
          !data
            ? "The target of each quarter, and what was won."
            : data.scope === "all"
              ? canSetTarget
                ? "The whole team, quarter by quarter. Choose a person to set their target."
                : "The whole team, quarter by quarter."
              : data.scope === "employee"
                ? `${data.employeeName}, quarter by quarter.`
                : "Your target, quarter by quarter."
        }
        aside={
          <>
            <PersonPicker />
            {canSetThis ? <Button className={FILL.action} onClick={() => setIsOpen(true)}>Set yearly target</Button> : null}
          </>
        }
      />
      <PartState query={query}>
        {({ quarters }) => (
          <div className="space-y-3">
            <QuarterTable quarters={quarters} />
            {/* The figures are live, not frozen at the end of a quarter,
                because freezing them would hide a correction. */}
            <Text variant="muted" className="max-w-[68ch]">
              These numbers are counted live. If a Sales Admin corrects a Won Opportunity, the numbers of a past quarter
              change, and so do the targets after it.
            </Text>
          </div>
        )}
      </PartState>
      {canSetThis && data?.employeeId ? (
        <TargetEditor
          employeeId={data.employeeId}
          employeeName={data.employeeName}
          calendarYear={data.calendarYear}
          open={isOpen}
          onOpenChange={setIsOpen}
        />
      ) : null}
    </>
  )
}
