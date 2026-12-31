"use client"

import type { ReactNode } from "react"
import { RiMoreLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/**
 * A small form or question that opens where it was asked for (owner,
 * 2026-12-31), so nobody loses their place in a list. It fades in and moves
 * 4px; with less motion asked for, it only fades.
 */
export function InlineBox({ title, description, tone = "plain", footer, children }: {
  title: ReactNode
  description?: ReactNode
  tone?: "plain" | "danger"
  footer: ReactNode
  children?: ReactNode
}) {
  return (
    <div
      role="group"
      aria-label={typeof title === "string" ? title : undefined}
      className={cn(
        "animate-in rounded-md border p-3 duration-150 ease-out-quint fade-in-0 slide-in-from-top-1 motion-reduce:slide-in-from-top-0",
        tone === "danger" ? "border-danger-line bg-danger-tint" : "border-line bg-surface-subtle"
      )}
    >
      <div className="text-body-sm font-bold text-ink">{title}</div>
      {description ? <p className="mt-0.5 text-caption leading-relaxed text-ink-muted">{description}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
      <div className="mt-3 flex flex-wrap justify-end gap-2">{footer}</div>
    </div>
  )
}

export interface MenuChoice {
  label: string
  onSelect: () => void
  danger?: boolean
}

/** The three dots at the end of a row. The menu grows from the button. */
export function RowMenu({ label, choices }: { label: string; choices: MenuChoice[] }) {
  if (choices.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button type="button" variant="ghost" size="icon" aria-label={label} className="relative z-10 size-7 shrink-0 text-ink-muted">
            <RiMoreLine className="size-4" aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        {choices.map((choice) => (
          <DropdownMenuItem key={choice.label} variant={choice.danger ? "destructive" : "default"} onClick={choice.onSelect} className="px-2 py-1.5 text-body-sm font-semibold">
            {choice.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
