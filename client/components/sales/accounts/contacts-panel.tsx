"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine, RiCloseLine, RiErrorWarningLine, RiMailLine, RiPhoneLine, RiStarFill, RiStarLine } from "@remixicon/react"

import { addContact, listContacts, setContactStatus, setPrimaryContact, updateContact } from "@/lib/api/sales/accounts"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound, useDraftState, useRestoredDraft } from "@/lib/drafts"
import { DraftNotice } from "@/components/dashboard/draft-notice"
import type {
  CreateSalesContactBody, SalesContactSummary, UpdateSalesContactBody,
} from "@/lib/api/types"
import { CONTACT_STATUS_LABEL, CONTACT_STATUS_TONE } from "@/components/sales/shared/sales-shared"
import { DialogActions, Field, FormError, RowActions, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tag } from "@/components/dashboard/tag"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"

function ContactRow({
  contact,
  onEdit,
  onMakePrimary,
  onVerify,
  pending,
  canManage,
  delayMs,
}: {
  contact: SalesContactSummary
  onEdit: () => void
  onMakePrimary: () => void
  onVerify: () => void
  pending: boolean
  canManage: boolean
  delayMs: number
}) {
  const actions = canManage
    ? [
        { kind: "edit" as const, label: "Edit", onClick: onEdit },
        ...(contact.isPrimary
          ? []
          : [{ kind: "custom" as const, label: "Make primary", icon: <RiStarLine className="size-3.5" aria-hidden />, onClick: onMakePrimary }]),
        ...(contact.status === "VERIFIED"
          ? []
          : [{ kind: "custom" as const, label: "Verify", icon: <RiPhoneLine className="size-3.5" aria-hidden />, onClick: onVerify }]),
      ]
    : []

  return (
    <li className="rise-in border-b border-surface-sunken py-3 last:border-b-0" style={{ animationDelay: `${delayMs}ms` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {contact.isPrimary ? (
              <RiStarFill className="size-3.5 shrink-0 text-warning" aria-hidden />
            ) : null}
            <span className="truncate text-body-sm font-semibold">{contact.name}</span>
          </div>
          {contact.designation ? (
            <div className="truncate text-caption text-ink-muted">{contact.designation}</div>
          ) : null}
          <div className="mt-1 space-y-0.5">
            {[contact.phone, ...contact.otherPhones].filter(Boolean).map((number, i) => (
              <div key={`${number}-${i}`} className="flex items-center gap-1.5 text-caption text-ink-soft">
                <RiPhoneLine className="size-3 shrink-0 text-ink-muted" aria-hidden />
                {number}
              </div>
            ))}
            {contact.email ? (
              <div className="flex items-center gap-1.5 text-caption text-ink-soft">
                <RiMailLine className="size-3 shrink-0 text-ink-muted" aria-hidden />
                {contact.email}
              </div>
            ) : null}
          </div>
        </div>
        <Tag label={CONTACT_STATUS_LABEL[contact.status]} tone={CONTACT_STATUS_TONE[contact.status]} />
      </div>
      {actions.length > 0 ? (
        <div className="mt-1.5">
          <RowActions actions={pending ? [] : actions} />
        </div>
      ) : null}
    </li>
  )
}

export function ContactsPanel({ accountId, canManage }: { accountId: string; canManage: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editingContact, setEditingContact] = useState<SalesContactSummary | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const addDraftKey = `contact-add:${accountId}`
  const addDraft = useDraftRound(addDraftKey)
  const [pendingContactId, setPendingContactId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)

  const contactsQuery = useQuery({
    queryKey: ["sales", "accounts", accountId, "contacts"],
    queryFn: () => listContacts(accessToken!, accountId),
    enabled: !!accessToken,
  })

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["sales", "accounts", accountId, "contacts"] })
    queryClient.invalidateQueries({ queryKey: ["sales", "accounts", accountId, "history"] })
    queryClient.invalidateQueries({ queryKey: ["sales", "dashboard"] })
  }

  const addMutation = useMutation({
    mutationFn: (body: CreateSalesContactBody) => addContact(accessToken!, accountId, body),
    onSuccess: () => {
      clearDraft(addDraftKey)
      setAddOpen(false)
      invalidate()
    },
    onError: (err) => setFormError(toMessage(err)),
  })

  const editMutation = useMutation({
    mutationFn: (body: UpdateSalesContactBody) => updateContact(accessToken!, editingContact!.id, body),
    onSuccess: () => {
      setEditingContact(null)
      invalidate()
    },
    onError: (err) => setFormError(toMessage(err)),
  })

  // Both row actions report failure the same way, in the panel rather than
  // the dialog: they are fired from a row, not a form, so there is no open
  // surface to put a message on. Without this a server refusal — a contact
  // deleted underneath you, access revoked mid-session — simply left the row
  // unchanged, which is indistinguishable from nothing having happened.
  const rowMutationOptions = {
    onMutate: (contactId: string) => {
      setRowError(null)
      setPendingContactId(contactId)
    },
    onSettled: () => setPendingContactId(null),
    onSuccess: () => {
      invalidate()
    },
    onError: (err: unknown) => setRowError(toMessage(err)),
  }

  const primaryMutation = useMutation({
    mutationFn: (contactId: string) => setPrimaryContact(accessToken!, contactId),
    ...rowMutationOptions,
  })

  const verifyMutation = useMutation({
    mutationFn: (contactId: string) => setContactStatus(accessToken!, contactId, { status: "VERIFIED" }),
    ...rowMutationOptions,
  })

  function openEdit(contact: SalesContactSummary) {
    setFormError(null)
    setEditingContact(contact)
  }

  if (contactsQuery.isPending) return <PanelSkeleton />
  if (contactsQuery.isError) return <PanelError onRetry={() => contactsQuery.refetch()} />

  const contacts = contactsQuery.data ?? []
  const noneVerified = contacts.length > 0 && !contacts.some((c) => c.status === "VERIFIED")

  return (
    <Panel>
      <PanelHeading
        title="Contacts"
        action={
          canManage ? (
            <Button
              onClick={() => {
                setFormError(null)
                setAddOpen(true)
              }}
              className="h-auto rounded-md bg-action px-2.5 py-1.5 text-caption font-bold text-on-dark hover:bg-action-hover"
            >
              Add
            </Button>
          ) : undefined
        }
      />

      {/* The server's own sentence, shown as written — its refusals carry
          counts and names the client does not have. */}
      {rowError ? (
        <p
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-md border border-danger-line bg-danger-tint px-3 py-2 text-caption leading-relaxed font-semibold text-danger"
        >
          <RiErrorWarningLine className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{rowError}</span>
        </p>
      ) : null}

      {noneVerified ? (
        <p className="mb-3 rounded-md border border-warning-line bg-warning-tint px-3 py-2 text-caption leading-relaxed text-warning">
          Nobody on this account has been reached yet.
        </p>
      ) : null}

      {contacts.length === 0 ? (
        <p className="py-4 text-center text-caption text-ink-muted">
          {canManage ? "No contacts yet. Add the first person here." : "No contacts yet."}
        </p>
      ) : (
        <ul>
          {contacts.map((c, i) => (
            <ContactRow
              key={c.id}
              contact={c}
              pending={pendingContactId === c.id}
              canManage={canManage}
              delayMs={Math.min(i, 8) * 24}
              onEdit={() => openEdit(c)}
              onMakePrimary={() => primaryMutation.mutate(c.id)}
              onVerify={() => verifyMutation.mutate(c.id)}
            />
          ))}
        </ul>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a contact</DialogTitle>
          </DialogHeader>
          {addOpen ? (
            <ContactForm
              key={addDraft.round}
              idPrefix="contact"
              draftKey={addDraftKey}
              onStartAgain={addDraft.startAgain}
              submitLabel="Add contact"
              pending={addMutation.isPending}
              error={formError}
              onError={setFormError}
              onSubmit={(v) =>
                addMutation.mutate({
                  name: v.name,
                  designation: v.designation || undefined,
                  phone: v.phone ?? undefined,
                  otherPhones: v.otherPhones,
                  email: v.email || undefined,
                })
              }
              onCancel={() => {
                // Cancel throws the draft away. A click outside keeps it.
                clearDraft(addDraftKey)
                setAddOpen(false)
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editingContact !== null} onOpenChange={(open) => !open && setEditingContact(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editingContact?.name ?? "contact"}</DialogTitle>
          </DialogHeader>
          {editingContact ? (
            <ContactForm
              key={editingContact.id}
              idPrefix="contact-edit"
              draftKey={null}
              initial={editingContact}
              submitLabel="Save changes"
              pending={editMutation.isPending}
              error={formError}
              onError={setFormError}
              onSubmit={(v) =>
                editMutation.mutate({
                  name: v.name,
                  designation: v.designation || null,
                  phone: v.phone,
                  otherPhones: v.otherPhones,
                  email: v.email || null,
                })
              }
              onCancel={() => setEditingContact(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Panel>
  )
}

/** A person can have more than one number (owner, 2026-12-10): the main one and up to 4 more. */
const MAX_PHONES = 5

type ContactValues = { name: string; designation: string; phone: string | null; otherPhones: string[]; email: string }

/** One form for Add and Edit. Add keeps a draft when it is closed by a click outside. */
function ContactForm({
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
  initial?: SalesContactSummary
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
              className="inline-flex items-center gap-1 text-caption font-bold text-ink-body hover:underline focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:py-2"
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
      {error ? <FormError>{error}</FormError> : null}
      <DialogFooter>
        <DialogActions pending={pending} submitLabel={submitLabel} disabled={false} onCancel={onCancel} onSubmit={() => submit()} />
      </DialogFooter>
    </form>
  )
}
