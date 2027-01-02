"use client"

import { useState } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { CONTACT_ROLE_HELP, type ContactRoleKey } from "@/lib/help/contact-roles"

function RoleDetails({ role }: { role: ContactRoleKey }) {
  const help = CONTACT_ROLE_HELP[role]
  return (
    <dl className="space-y-1 text-caption leading-relaxed text-ink-soft">
      <dt className="font-bold text-ink">How to know</dt>
      <dd>{help.howToKnow}</dd>
      <dt className="font-bold text-ink">Example</dt>
      <dd>{help.example}</dd>
      <dt className="font-bold text-ink">Common mistake</dt>
      <dd>{help.mistake}</dd>
      <dt className="font-bold text-ink">Ask yourself</dt>
      <dd>{help.askYourself}</dd>
    </dl>
  )
}

/** A tick box with its short line always shown, and an example that opens in place. */
export function RoleTickBox({
  idPrefix, role, checked, onChange,
}: {
  idPrefix: string
  role: ContactRoleKey
  checked: boolean
  onChange: (next: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const help = CONTACT_ROLE_HELP[role]
  const id = `${idPrefix}-${role}`
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 pointer-coarse:min-h-11">
        <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)} />
        <label htmlFor={id} className="text-body-sm font-semibold">{help.label}</label>
      </div>
      <p className="text-caption text-ink-muted">{help.short}</p>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="text-caption font-bold text-ink-body underline focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:min-h-11"
      >
        {open ? "Hide the example" : "See an example"}
      </button>
      {open ? <RoleDetails role={role} /> : null}
    </div>
  )
}

/** Both roles side by side, stacked on a phone. */
export function ContactRoleHelp() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(Object.keys(CONTACT_ROLE_HELP) as ContactRoleKey[]).map((role) => (
        <section key={role} className="space-y-2">
          <p className="text-body-sm font-bold">{CONTACT_ROLE_HELP[role].label}</p>
          <p className="text-caption">{CONTACT_ROLE_HELP[role].short}</p>
          <RoleDetails role={role} />
        </section>
      ))}
    </div>
  )
}
