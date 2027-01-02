"use client"

import { useState } from "react"
import { RiAddLine, RiCloseLine } from "@remixicon/react"

import { CheckboxField, DialogActions, Field, FormError } from "@/components/dashboard/record-kit"
import { DraftNotice } from "@/components/dashboard/draft-notice"
import { ChoiceChips } from "@/components/sales/shared/choice-chips"
import { MoreDetails } from "@/components/sales/shared/more-details"
import { CONTACT_STATUS_LABEL } from "@/components/sales/shared/sales-shared"
import { Textarea } from "@/components/ui/textarea"
import { RoleTickBox } from "@/components/sales/contacts/contact-role-help"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { SalesContactStatus, SalesContactSummary } from "@/lib/api/types"
import { useDraftState, useRestoredDraft } from "@/lib/drafts"

/** A person can have more than one number (owner, 2026-12-10): the main one and up to 4 more. */
const MAX_PHONES = 5

export type ContactValues = {
  name: string
  designation: string
  phone: string | null
  otherPhones: string[]
  email: string
  isChampion: boolean
  isEconomicBuyer: boolean
  note: string
  /** Edit only: a new contact starts as not checked. */
  status?: SalesContactStatus
  isPrimary?: boolean
}

const CHECKED = (Object.keys(CONTACT_STATUS_LABEL) as SalesContactStatus[]).map((value) => ({ value, label: CONTACT_STATUS_LABEL[value] }))

/** One form for Add and Edit. Add keeps a draft when it is closed by a click outside. */
export function ContactForm({
  idPrefix,
  draftKey,
  onStartAgain,
  initial,
  submitLabel,
  pending,
  error,
  onError,
  onSubmit,
  onCancel,
}: {
  idPrefix: string
  draftKey: string | null
  onStartAgain?: () => void
  initial?: Partial<SalesContactSummary>
  submitLabel: string
  pending: boolean
  error: string | null
  onError: (message: string | null) => void
  onSubmit: (values: ContactValues) => void
  onCancel: () => void
}) {
  const restored = useRestoredDraft(draftKey)
  const [name, setName] = useDraftState(draftKey, "name", initial?.name ?? "")
  const [designation, setDesignation] = useDraftState(draftKey, "designation", initial?.designation ?? "")
  const [phones, setPhones] = useDraftState<string[]>(draftKey, "phones", [initial?.phone ?? "", ...(initial?.otherPhones ?? [])])
  const [email, setEmail] = useDraftState(draftKey, "email", initial?.email ?? "")
  const [isChampion, setChampion] = useDraftState(draftKey, "isChampion", initial?.isChampion ?? false)
  const [isEconomicBuyer, setEconomicBuyer] = useDraftState(draftKey, "isEconomicBuyer", initial?.isEconomicBuyer ?? false)
  const [note, setNote] = useDraftState(draftKey, "note", initial?.note ?? "")
  const [status, setStatus] = useState(initial?.status)
  const [isPrimary, setPrimary] = useState(initial?.isPrimary)
  // The box just added gets the cursor, so the person can type at once.
  const [focusIndex, setFocusIndex] = useState<number | null>(null)

  function submit(e?: React.FormEvent) {
    e?.preventDefault()
    onError(null)
    const numbers = phones.map((p) => p.trim()).filter(Boolean)
    if (!name.trim()) return onError("A contact needs a name.")
    if (numbers.length === 0 && !email.trim()) {
      return onError("Add a phone number or an email. A contact needs at least one way to reach them.")
    }
    onSubmit({
      name: name.trim(),
      designation: designation.trim(),
      phone: numbers[0] ?? null,
      otherPhones: numbers.slice(1),
      email: email.trim(),
      isChampion,
      isEconomicBuyer,
      note: note.trim(),
      status,
      isPrimary,
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {restored && onStartAgain ? <DraftNotice onStartAgain={onStartAgain} /> : null}
      <Field label="Name" htmlFor={`${idPrefix}-name`}>
        <Input id={`${idPrefix}-name`} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Designation" htmlFor={`${idPrefix}-designation`} hint="Optional." help="Their job title, like Procurement Manager.">
        <Input id={`${idPrefix}-designation`} value={designation} onChange={(e) => setDesignation(e.target.value)} />
      </Field>
      <Field label="Phone" htmlFor={`${idPrefix}-phone-0`}>
        <div className="space-y-2">
          {phones.map((number, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                id={`${idPrefix}-phone-${i}`}
                aria-label={i === 0 ? undefined : `Phone number ${i + 1}`}
                value={number}
                inputMode="tel"
                autoFocus={i === focusIndex}
                onChange={(e) => setPhones((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))}
              />
              {i > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  aria-label={`Remove phone number ${i + 1}`}
                  onClick={() => setPhones((prev) => prev.filter((_, j) => j !== i))}
                  className="size-9 shrink-0 p-0"
                >
                  <RiCloseLine className="size-4" aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {phones.length < MAX_PHONES ? (
            <button
              type="button"
              onClick={() => {
                setFocusIndex(phones.length)
                setPhones((prev) => [...prev, ""])
              }}
              className="inline-flex items-center gap-1 text-caption font-bold text-ink-body hover:underline focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              <RiAddLine className="size-3.5" aria-hidden />
              Add another number
            </button>
          ) : null}
        </div>
      </Field>
      <Field label="Email" htmlFor={`${idPrefix}-email`}>
        <Input id={`${idPrefix}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {/* One hint under the pair rather than "Optional." under each: either
          will do, but one of them is required. */}
      <p className="-mt-2 text-caption leading-relaxed text-ink-muted">
        Give at least one: a phone number or an email. Without one there is no way to reach this person.
      </p>
      <RoleTickBox idPrefix={idPrefix} role="CHAMPION" checked={isChampion} onChange={setChampion} />
      <RoleTickBox idPrefix={idPrefix} role="ECONOMIC_BUYER" checked={isEconomicBuyer} onChange={setEconomicBuyer} />
      {status ? (
        <>
          <Field label="Checked" help="Have you reached this person with these details?">
            <ChoiceChips label="Checked" choices={CHECKED} value={status} onChange={setStatus} />
          </Field>
          {initial?.isPrimary ? null : (
            <CheckboxField label="Main contact" checked={isPrimary ?? false} onChange={setPrimary} />
          )}
        </>
      ) : null}
      <MoreDetails startOpen={!!initial?.note}>
        <Field label="Note" htmlFor={`${idPrefix}-note`} hint="Optional.">
          <Textarea id={`${idPrefix}-note`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </MoreDetails>
      {error ? <FormError>{error}</FormError> : null}
      <DialogFooter>
        <DialogActions pending={pending} submitLabel={submitLabel} disabled={false} onCancel={onCancel} onSubmit={() => submit()} />
      </DialogFooter>
    </form>
  )
}
