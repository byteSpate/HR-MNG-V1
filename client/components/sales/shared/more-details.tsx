"use client"

import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"

/** Fields that are good to have but not needed today. Folded, so a form starts short. */
export function MoreDetails({ startOpen = false, children }: { startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <>
      <Button type="button" variant="link" aria-expanded={open} onClick={() => setOpen(!open)} className="justify-self-start p-0 text-caption font-bold">
        {open ? "Fewer details" : "More details"}
      </Button>
      {open ? children : null}
    </>
  )
}
