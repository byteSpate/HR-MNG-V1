"use client"

import { useState, type ReactNode } from "react"
import { RiFilter3Line } from "@remixicon/react"

import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { FILL } from "@/lib/design/fills"
import { cn } from "@/lib/utils"

/** Filters in a row on a computer. On a phone they wait behind one button, so the list starts higher. */
export function FilterSheet({ active, onClear, children }: { active: number; onClear: () => void; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <>
      <div className="hidden md:contents">{children}</div>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className={cn("gap-1.5 text-caption font-bold md:hidden", active > 0 && "border-action bg-action-soft text-action-ink")}>
        <RiFilter3Line className="size-4" aria-hidden />
        {active > 0 ? `Filters (${active})` : "Filters"}
      </Button>
      <AppDialog
        open={isOpen}
        onOpenChange={setOpen}
        title="Filters"
        footer={
          <>
            <Button type="button" variant="outline" disabled={active === 0} onClick={onClear} className="text-caption font-bold">Clear</Button>
            <Button type="button" onClick={() => setOpen(false)} className={cn("text-caption font-bold", FILL.action)}>Show the list</Button>
          </>
        }
      >
        <div className="grid gap-3 [&>*]:w-full [&>span]:grid [&>span]:grid-cols-[minmax(0,1fr)_auto]">{children}</div>
      </AppDialog>
    </>
  )
}
