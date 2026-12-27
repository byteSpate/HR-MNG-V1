"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { getSalesTargetYear, setSalesTarget } from "@/lib/api/sales/targets"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SalesTargetYear, SetSalesTargetBody } from "@/lib/api/types"
import { Field, FormError, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { dialogWidthClass } from "@/components/ds/dialog-sizes"
import { QuarterTable } from "@/components/sales/dashboard/quarter-table"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

/** The server's own rule, checked here too so the answer arrives before a round trip. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/

export function TargetEditor({
  employeeId,
  employeeName,
  calendarYear,
  open,
  onOpenChange,
}: {
  employeeId: string
  employeeName: string
  calendarYear: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { accessToken } = useSession()

  const yearQuery = useQuery({
    queryKey: salesKeys.targets(calendarYear, employeeId),
    queryFn: () => getSalesTargetYear(accessToken!, calendarYear, employeeId),
    enabled: !!accessToken && open,
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Wider than the default dialog: the five-column quarter table needs
          36rem, and in the default width it scrolled sideways and hid the
          Result and Deals columns. */}
      <DialogContent className={dialogWidthClass("lg")}>
        <DialogHeader>
          <DialogTitle>
            Target for {employeeName}, {calendarYear}
          </DialogTitle>
        </DialogHeader>

        <p className={`text-caption leading-relaxed ${TONE.muted}`}>
          A target is an amount of Opportunity value, in taka, to win between two dates in the year. It is
          split over the quarters those dates cover. A quarter the dates cover only in part gets a smaller
          share. If a quarter falls short, the shortfall is added to the next quarter. Winning more than a
          quarter&rsquo;s target does not lower the next one. HR may use this target in a KPI. A change here does
          not change that KPI. HR sees a notice on the scorecard and decides.
        </p>

        {yearQuery.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : yearQuery.isError ? (
          <PanelAlert>{toMessage(yearQuery.error)}</PanelAlert>
        ) : (
          <>
            <QuarterTable quarters={yearQuery.data.quarters} />
            {/* Keyed by what is saved, so the fields start from the stored
                target and refill after each save. */}
            <TargetForm
              key={`${yearQuery.data.yearlyTarget ?? "none"}-${yearQuery.data.startDate ?? ""}-${yearQuery.data.endDate ?? ""}`}
              employeeId={employeeId}
              calendarYear={calendarYear}
              year={yearQuery.data}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function TargetForm({
  employeeId,
  calendarYear,
  year,
}: {
  employeeId: string
  calendarYear: number
  year: SalesTargetYear
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()

  const [amount, setAmount] = useState(year.yearlyTarget ?? "")
  // The whole year unless a saved target says otherwise (owner, 2026-11-10).
  const [startDate, setStartDate] = useState(year.startDate ?? `${calendarYear}-01-01`)
  const [endDate, setEndDate] = useState(year.endDate ?? `${calendarYear}-12-31`)
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: (body: SetSalesTargetBody) => setSalesTarget(accessToken!, body),
    onSuccess: () => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: salesKeys.targets(calendarYear, employeeId) })
      queryClient.invalidateQueries({ queryKey: ["sales", "dashboard"] })
    },
    // Verbatim: the server's refusal says which rule was broken.
    onError: (err) => setError(toMessage(err)),
  })

  function handleSave() {
    // Commas are how people write taka; the server wants digits.
    const clean = amount.replace(/[,\s]/g, "")
    if (!MONEY.test(clean) || Number(clean) <= 0) {
      setError("Enter the target in taka, more than 0. For example 4000000 or 40,00,000.")
      return
    }
    if (!startDate || !endDate || startDate > endDate) {
      setError("Choose a From date that is on or before the To date.")
      return
    }
    setError(null)
    save.mutate({ employeeId, calendarYear, amount: clean, startDate, endDate })
  }

  return (
    <>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            label="Target (৳)"
            htmlFor="target-amount"
            help="The Opportunity value to win between From and To, in taka. Commas are fine."
          >
            <Input
              id="target-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label="From"
          htmlFor="target-from"
          help="The first day the target counts. Choose a later date for somebody who joined during the year."
        >
          <Input
            id="target-from"
            type="date"
            min={`${calendarYear}-01-01`}
            max={`${calendarYear}-12-31`}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </Field>
        <Field
          label="To"
          htmlFor="target-to"
          help="The last day the target counts. A quarter the dates cover only in part gets a smaller share."
        >
          <Input
            id="target-to"
            type="date"
            min={`${calendarYear}-01-01`}
            max={`${calendarYear}-12-31`}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
      </div>

      {error ? <FormError>{error}</FormError> : null}

      <DialogFooter>
        <Button
          type="button"
          disabled={save.isPending || !amount.trim()}
          onClick={handleSave}
          className="h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
        >
          {save.isPending ? "Saving…" : "Set target"}
        </Button>
      </DialogFooter>
    </>
  )
}
