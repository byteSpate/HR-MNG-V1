"use client"

import { RiAddLine, RiCloseLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ItemRow } from "./form-state"

export const newRow = (name = "", description?: string): ItemRow => ({ key: crypto.randomUUID(), name, quantity: "1", ...(description ? { description } : {}) })

/** Products with a quantity, or modules with only a name. Brand, model and price come later, in their own tab. */
export function RowsEditor({ kind, rows, onChange }: { kind: "product" | "module"; rows: ItemRow[]; onChange: (rows: ItemRow[]) => void }) {
  const change = (key: string, part: Partial<ItemRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...part } : r)))
  return (
    <div className="grid gap-2">
      {rows.map((row, i) => (
        <div key={row.key} className={kind === "product" ? "grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]" : "grid grid-cols-[minmax(0,1fr)_auto] gap-2"}>
          <Input
            aria-label={`Name of ${kind} ${i + 1}`}
            autoFocus={i === rows.length - 1 && !row.name}
            maxLength={180}
            value={row.name}
            onChange={(e) => change(row.key, { name: e.target.value })}
            placeholder={kind === "product" ? "Rack server" : "Leave and attendance"}
            className={kind === "product" ? "max-sm:col-span-2" : undefined}
          />
          {kind === "product" ? (
            <Input aria-label={`Quantity of ${kind} ${i + 1}`} inputMode="numeric" value={row.quantity} onChange={(e) => change(row.key, { quantity: e.target.value })} placeholder="Quantity" />
          ) : null}
          <Button type="button" variant="ghost" size="icon" aria-label={`Take ${row.name || `${kind} ${i + 1}`} off`} onClick={() => onChange(rows.filter((r) => r.key !== row.key))}>
            <RiCloseLine className="size-4" aria-hidden />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" disabled={rows.length >= 100} onClick={() => onChange([...rows, newRow()])} className="gap-1 justify-self-start text-caption font-bold">
        <RiAddLine className="size-4" aria-hidden />
        Add a {kind}
      </Button>
    </div>
  )
}
