"use client"

import { useState } from "react"
import { RiMoreLine } from "@remixicon/react"

import { AppDialog } from "@/components/ds/app-dialog"
import { cn } from "@/lib/utils"
import type { RecordTab } from "./record-tabs"

const PRESS = "cursor-pointer focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none focus-visible:ring-inset"

function Count({ tab }: { tab: Pick<RecordTab<string>, "count" | "alert"> }) {
  if (tab.alert) return <span className="rounded-sm bg-danger-soft px-1.5 text-caption font-semibold text-danger tabular-nums">{tab.alert}</span>
  return tab.count ? <span className="text-caption font-semibold text-ink-muted tabular-nums">{tab.count}</span> : null
}

/** On a phone: the three main tabs, and More with every tab in it. Nothing slides sideways. */
export function PhoneTabs<T extends string>({ tabs, main, value, onChange }: { tabs: RecordTab<T>[]; main: readonly T[]; value: T; onChange: (next: T) => void }) {
  const [isOpen, setOpen] = useState(false)
  const first = tabs.filter((t) => main.includes(t.value))
  const inMore = tabs.find((t) => t.value === value && !main.includes(t.value))
  // A late task behind More must still be seen.
  const hidden = tabs.find((t) => t.alert && !main.includes(t.value))
  const cell = (on: boolean) =>
    cn("flex min-h-12 min-w-0 flex-col items-center justify-center border-b-2 px-1 text-center text-caption leading-tight font-semibold", PRESS, on ? "border-action text-ink" : "border-transparent text-ink-muted")
  return (
    <nav aria-label="Parts of this page" className="grid auto-cols-fr grid-flow-col border-b border-line md:hidden">
      {first.map((t) => (
        <button key={t.value} type="button" aria-current={t.value === value ? "page" : undefined} onClick={() => onChange(t.value)} className={cell(t.value === value)}>
          {t.label}
          <Count tab={t} />
        </button>
      ))}
      <button type="button" aria-haspopup="dialog" aria-expanded={isOpen} onClick={() => setOpen(true)} className={cell(!!inMore)}>
        <span className="inline-flex items-center gap-1">{inMore ? inMore.label : "More"}<RiMoreLine className="size-4 shrink-0" aria-hidden /></span>
        {/* Under another tab's name the number would read as that tab's. */}
        {hidden && (!inMore || inMore.value === hidden.value) ? <Count tab={{ alert: hidden.alert }} /> : null}
      </button>
      <AppDialog open={isOpen} onOpenChange={setOpen} title="Go to">
        <ul className="divide-y divide-line">
          {tabs.map((t) => (
            <li key={t.value}>
              <button
                type="button"
                aria-current={t.value === value ? "page" : undefined}
                onClick={() => {
                  onChange(t.value)
                  setOpen(false)
                }}
                className={cn("flex min-h-12 w-full items-center gap-3 text-left text-body-sm font-semibold", PRESS, t.value === value && "text-action-ink")}
              >
                {t.icon ? <t.icon className="size-4 shrink-0 text-ink-muted" aria-hidden /> : null}
                <span className="min-w-0 flex-1">{t.label}</span>
                <Count tab={t} />
              </button>
            </li>
          ))}
        </ul>
      </AppDialog>
    </nav>
  )
}
