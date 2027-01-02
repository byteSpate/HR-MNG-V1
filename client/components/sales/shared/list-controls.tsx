"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { RiArrowDownLine, RiArrowUpDownLine, RiArrowUpLine, type RemixiconComponentType } from "@remixicon/react"

import { replaceAddress } from "@/lib/nav/window-back"
import { createIntent } from "@/lib/query/intent"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/**
 * The controls around a Sales list (owner, 2026-12-31): tabs that carry their
 * own count, filters that carry theirs, and headings that sort. All of them
 * write to the page address, so Back brings the list as it was.
 */

/** Reads and changes the page address without a page load or a history step. */
export function useListParams() {
  const params = useSearchParams()
  const set = (changes: Record<string, string | null>) => {
    // The live address, not `params`: two changes in one click must both land.
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") url.searchParams.delete(key)
      else url.searchParams.set(key, value)
    }
    replaceAddress(url, { tellRouter: true })
  }
  return { get: (key: string) => params.get(key), set }
}

/** The value when it is one of the choices, or the fallback. An address can say anything. */
export function oneOf<T extends string, F>(value: string | null, choices: readonly T[], fallback: F): T | F {
  return choices.includes(value as T) ? (value as T) : fallback
}

export interface CountTab<T extends string> {
  value: T
  label: string
  /** Undefined while it loads: no number is better than a wrong one. */
  count: number | undefined
  /** A second fact beside the count, like the ongoing value. */
  extra?: string
  /** Red once above zero: these need somebody. */
  alert?: boolean
}

export function CountTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: CountTab<T>[]; value: T; onChange: (next: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col border-b border-line px-1 md:flex md:flex-wrap md:gap-x-6 md:px-5">
      {tabs.map((tab) => {
        const on = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(tab.value)}
            className={cn(
              // On a phone every tab gets the same width and its number goes under the name, so none is cut off.
              "relative flex min-h-14 min-w-0 cursor-pointer flex-col-reverse items-center justify-center gap-0.5 px-1 text-center text-caption leading-tight font-semibold transition-colors duration-150 md:h-11 md:min-h-0 md:flex-row-reverse md:gap-2 md:px-0 md:text-body-sm md:whitespace-nowrap",
              "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-action after:opacity-0 focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none focus-visible:ring-inset",
              on ? "text-ink after:opacity-100" : "text-ink-muted hover:text-ink"
            )}
          >
            {tab.extra ? <span className="hidden text-caption font-normal text-ink-muted tabular-nums md:inline">{tab.extra}</span> : null}
            {tab.count === undefined ? null : (
              <span className={cn("rounded-sm px-1.5 py-0.5 text-caption font-semibold tabular-nums", tab.alert && tab.count > 0 ? "bg-danger-soft text-danger" : on ? "bg-action-soft text-action-ink" : "bg-surface-sunken text-ink-muted")}>
                {tab.count}
              </span>
            )}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export interface CountChip<T extends string> {
  value: T
  label: string
  icon: RemixiconComponentType
  count: number
  tone?: "danger" | "warning"
}

/** Filters that say how many rows each one leaves. Press again to take it off. */
export function CountChips<T extends string>({ title, chips, value, onChange, children }: { title: string; chips: CountChip<T>[]; value: T | null; onChange: (next: T | null) => void; children?: ReactNode }) {
  // On a phone only the buttons that lead somewhere, so the list itself is on the first screen.
  const isQuiet = !children && !value && chips.every((chip) => chip.count === 0)
  return (
    <div role="group" aria-label={title} className={cn("flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-3 sm:px-5", isQuiet && "max-md:hidden")}>
      <span className="mr-1 text-caption font-bold text-ink">{title}</span>
      {chips.map((chip) => {
        const on = chip.value === value
        const color = chip.count === 0 ? "text-ink-muted" : chip.tone === "danger" ? "text-danger" : chip.tone === "warning" ? "text-warning" : "text-ink"
        return (
          <button
            key={chip.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : chip.value)}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-caption font-semibold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:min-h-11",
              "focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
              on ? "border-action bg-action text-on-dark" : "border-line bg-surface text-ink hover:border-line-strong",
              chip.count === 0 && !on && "max-md:hidden"
            )}
          >
            <chip.icon className={cn("size-3.5", on ? "" : color)} aria-hidden />
            {chip.label}
            <span className={cn("tabular-nums", on ? "" : color)}>{chip.count}</span>
          </button>
        )
      })}
      {children}
    </div>
  )
}

export interface SortColumn<S extends string> {
  key: S
  label: string
  /** Which way the first press sorts: numbers biggest first, names from A. */
  first: "asc" | "desc"
}

/** A heading that sorts. The arrow says which way; a faint pair says it can. */
export function SortHeading<S extends string>({ column, sort, dir, onSort }: { column: SortColumn<S>; sort: S | null; dir: "asc" | "desc"; onSort: (sort: S, dir: "asc" | "desc") => void }) {
  const on = sort === column.key
  const next = on ? (dir === "asc" ? "desc" : "asc") : column.first
  const Arrow = on ? (dir === "asc" ? RiArrowUpLine : RiArrowDownLine) : RiArrowUpDownLine
  return (
    <button
      type="button"
      onClick={() => onSort(column.key, next)}
      aria-label={`Sort by ${column.label}${on ? `, now ${dir === "asc" ? "going up" : "going down"}` : ""}`}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 text-left font-bold tracking-wide uppercase transition-colors duration-150 hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
        on ? "text-ink" : "text-ink-muted"
      )}
    >
      {column.label}
      <Arrow className={cn("size-3.5 shrink-0", on ? "" : "opacity-45")} aria-hidden />
    </button>
  )
}

/** The same sorting on a phone, where the rows are blocks and have no headings. */
export function SortSelect<S extends string>({ columns, sort, dir, onSort }: { columns: SortColumn<S>[]; sort: S; dir: "asc" | "desc"; onSort: (sort: S, dir: "asc" | "desc") => void }) {
  const current = columns.find((c) => c.key === sort)
  const Arrow = dir === "asc" ? RiArrowUpLine : RiArrowDownLine
  return (
    <span className="flex gap-2 md:hidden">
      <Select value={sort} onValueChange={(v) => { const next = columns.find((c) => c.key === v); if (next) onSort(next.key, next.first) }}>
        <SelectTrigger aria-label="Sort by" className="h-9 w-auto min-w-36">
          <SelectValue>{() => `Sort: ${current?.label ?? ""}`}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" size="icon" aria-label={dir === "asc" ? "Going up. Press to turn around" : "Going down. Press to turn around"} onClick={() => onSort(sort, dir === "asc" ? "desc" : "asc")} className="size-9">
        <Arrow className="size-4" aria-hidden />
      </Button>
    </span>
  )
}

/** Handlers for a list's rows: resting on one, or reaching it with the keyboard, loads it. */
export function useRowIntent(load: (id: string) => void) {
  const [intent] = useState(() => createIntent(load))
  useEffect(() => intent.setLoad(load))
  useEffect(() => intent.leave, [intent])
  return intent
}
