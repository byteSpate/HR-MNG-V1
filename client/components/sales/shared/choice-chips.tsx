"use client"

import { useState } from "react"

import { cn } from "@/lib/utils"
import { addDays } from "@/components/sales/tasks/logs-days"
import { Input } from "@/components/ui/input"

export interface Choice<T> {
  value: T
  label: string
}

/** Answers as buttons: one press, and every choice can be seen. */
export function ChoiceChips<T extends string>({ label, choices, value, onChange, className }: {
  /** For screen readers, or shown above with `Field`. */
  label: string
  choices: readonly Choice<T>[]
  value: T | null
  onChange: (next: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {choices.map((choice) => {
        const on = choice.value === value
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(choice.value)}
            className={cn(
              "inline-flex min-h-8 cursor-pointer items-center justify-center rounded-md pointer-coarse:min-w-11 border px-3 py-1 text-left text-caption font-semibold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:min-h-11",
              "focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
              on ? "border-action bg-action text-on-dark" : "border-line bg-surface text-ink hover:border-line-strong"
            )}
          >
            {choice.label}
          </button>
        )
      })}
    </div>
  )
}

const AHEAD = [["Today", 0], ["Tomorrow", 1], ["Next week", 7]] as const
const BACK = [["Today", 0], ["Yesterday", -1]] as const

/** A day in one press, or any day from the calendar. */
export function DayChips({ id, label, today, direction, value, onChange }: {
  id: string
  label: string
  today: string
  /** `back` is for work already done: it offers no day after today. */
  direction: "ahead" | "back"
  value: string
  onChange: (day: string) => void
}) {
  const near = (direction === "ahead" ? AHEAD : BACK).map(([name, days]) => ({ value: addDays(today, days), label: name as string }))
  const [isOther, setOther] = useState(() => value !== "" && !near.some((d) => d.value === value))
  return (
    <div className="grid gap-2">
      <ChoiceChips
        label={label}
        choices={[...near, { value: "other", label: "Another day" }]}
        value={isOther ? "other" : value}
        onChange={(next) => {
          setOther(next === "other")
          if (next !== "other") onChange(next)
        }}
      />
      {isOther ? (
        <Input id={id} type="date" aria-label={`${label}: pick the day`} max={direction === "back" ? today : undefined} value={value} onChange={(e) => onChange(e.target.value)} className="sm:max-w-48" />
      ) : null}
    </div>
  )
}
