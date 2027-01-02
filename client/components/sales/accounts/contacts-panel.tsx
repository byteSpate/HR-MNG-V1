"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiArrowDownSLine, RiMailLine, RiPhoneLine, RiStarFill } from "@remixicon/react"

import { PanelAlert, RowActions, type RowAction, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ContactForm, type ContactValues } from "@/components/sales/contacts/contact-form"
import { saveContact } from "@/components/sales/contacts/save-contact"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"
import { InlineBox } from "@/components/sales/shared/inline-box"
import { CONTACT_STATUS_LABEL } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AppDialogRoot } from "@/components/ds/app-dialog"
import { addContact, deleteContact, listContacts } from "@/lib/api/sales/accounts"
import type { CreateSalesContactBody, SalesContactSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound } from "@/lib/drafts"
import { FILL } from "@/lib/design/fills"
import { roleLabels } from "@/lib/help/contact-roles"
import { cn } from "@/lib/utils"

/** The Add a contact form in its box. Used by the Contacts tab and by the page's header button. */
export function AccountContactDialog({ accountId, open, onOpenChange }: { accountId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<string | null>(null)
  const draftKey = `contact-add:${accountId}`
  const draft = useDraftRound(draftKey)
  const add = useMutation({
    mutationFn: (body: CreateSalesContactBody) => addContact(accessToken!, accountId, body),
    onSuccess: () => {
      clearDraft(draftKey)
      onOpenChange(false)
      queryClient.invalidateQueries({ queryKey: ["sales"] })
    },
    onError: (err) => setFormError(toMessage(err)),
  })
  return (
    <AppDialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent fromBottom>
        <DialogHeader>
          <DialogTitle>Add a contact</DialogTitle>
        </DialogHeader>
        {open ? (
          <ContactForm
            key={draft.round}
            idPrefix="contact"
            draftKey={draftKey}
            onStartAgain={draft.startAgain}
            submitLabel="Add contact"
            pending={add.isPending}
            error={formError}
            onError={setFormError}
            onSubmit={(v) =>
              add.mutate({
                name: v.name,
                designation: v.designation || undefined,
                phone: v.phone ?? undefined,
                otherPhones: v.otherPhones,
                email: v.email || undefined,
                isChampion: v.isChampion,
                isEconomicBuyer: v.isEconomicBuyer,
                note: v.note || undefined,
              })
            }
            onCancel={() => {
              // Cancel throws the draft away. A click outside keeps it.
              clearDraft(draftKey)
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </AppDialogRoot>
  )
}

const TOUCH = "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-surface px-4 text-caption font-bold text-ink"

function ContactRow({ contact, canManage }: { contact: SalesContactSummary; canManage: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<"edit" | "delete" | null>(null)
  const [isOpen, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const show = (next: "edit" | "delete") => {
    setError(null)
    setMode(mode === next ? null : next)
  }
  // Everything under "sales": the list, Key people, the tab's number, and the Contacts page.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["sales"] })
  const edit = useMutation({
    mutationFn: (values: ContactValues) => saveContact(accessToken!, contact, values),
    onSuccess: async () => {
      await refresh()
      setMode(null)
    },
    onError: (err) => setError(toMessage(err)),
  })
  const remove = useMutation({
    mutationFn: () => deleteContact(accessToken!, contact.id),
    onSuccess: () => refresh(),
    onError: (err) => setError(toMessage(err)),
  })

  const actions: RowAction[] = [
    { kind: "edit", label: "Edit", onClick: () => show("edit") },
    { kind: "delete", label: "Delete", onClick: () => show("delete") },
  ]

  return (
    <li className="border-b border-surface-sunken py-3 last:border-b-0">
      <div className="relative flex items-start justify-between gap-3">
        <button type="button" aria-expanded={isOpen} aria-label={`Show what you can do with ${contact.name}`} onClick={() => setOpen(!isOpen)} className="absolute -inset-y-2 inset-x-0 z-10 cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none md:hidden" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {contact.isPrimary ? <RiStarFill className="size-3.5 shrink-0 text-warning" aria-label="Main contact" /> : null}
            <span className="text-body-sm font-semibold [overflow-wrap:anywhere]">{contact.name}</span>
            {roleLabels(contact).map((label) => <Tag key={label} label={label} tone="neutral" />)}
          </div>
          <div className="mt-0.5 text-caption text-ink-muted [overflow-wrap:anywhere]">
            {[contact.designation, contact.phone, contact.email].filter(Boolean).join(" · ") || "No phone or email yet"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {contact.status === "VERIFIED" ? null : <span className="text-caption font-semibold text-warning">{CONTACT_STATUS_LABEL[contact.status]}</span>}
          {canManage ? <span className="hidden md:block"><RowActions actions={actions} /></span> : null}
          <RiArrowDownSLine className={cn("size-5 text-ink-muted transition-transform motion-reduce:transition-none md:hidden", isOpen && "rotate-180")} aria-hidden />
        </div>
      </div>
      {isOpen ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 md:hidden">
          {contact.phone ? <a href={`tel:${contact.phone}`} className={TOUCH}><RiPhoneLine className="size-4" aria-hidden />Call</a> : null}
          {contact.email ? <a href={`mailto:${contact.email}`} className={TOUCH}><RiMailLine className="size-4" aria-hidden />Email</a> : null}
          {canManage ? <RowActions actions={actions} /> : null}
          {!contact.phone && !contact.email && !canManage ? <p className="text-caption text-ink-muted">No phone or email yet.</p> : null}
        </div>
      ) : null}
      {mode === "edit" ? (
        <div className="mt-3 animate-in rounded-md border border-line bg-surface-subtle p-3 duration-150 ease-out-quint fade-in-0 slide-in-from-top-1 motion-reduce:slide-in-from-top-0">
          <ContactForm
            idPrefix={`contact-${contact.id}`}
            draftKey={null}
            initial={contact}
            submitLabel="Save changes"
            pending={edit.isPending}
            error={error}
            onError={setError}
            onSubmit={(v) => edit.mutate(v)}
            onCancel={() => setMode(null)}
          />
        </div>
      ) : null}
      {mode === "delete" ? (
        <div className="mt-3">
          <InlineBox
            tone="danger"
            title={`Delete ${contact.name}?`}
            description="They will leave all lists. Old meetings will still show their name."
            footer={
              <>
                <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setMode(null)} className="h-8 px-3 text-caption font-bold">
                  Keep
                </Button>
                <Button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={cn("h-8 px-3 text-caption font-bold", FILL.danger)}>
                  {remove.isPending ? "Deleting…" : "Delete"}
                </Button>
              </>
            }
          >
            {error ? <PanelAlert>{error}</PanelAlert> : null}
          </InlineBox>
        </div>
      ) : null}
    </li>
  )
}

export function ContactsPanel({ accountId, canManage }: { accountId: string; canManage: boolean }) {
  const { accessToken } = useSession()
  const [addOpen, setAddOpen] = useState(false)

  const contactsQuery = useQuery({
    queryKey: ["sales", "accounts", accountId, "contacts"],
    queryFn: () => listContacts(accessToken!, accountId),
    enabled: !!accessToken,
  })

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
            <span className="flex items-center gap-3">
              <Link href={`/sales/contacts?accountId=${accountId}`} className="text-caption font-bold underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
                Open in Contacts
              </Link>
              <Button
                onClick={() => setAddOpen(true)}
                className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
              >
                Add contact
              </Button>
            </span>
          ) : undefined
        }
      />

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
          {contacts.map((c) => (
            <ContactRow key={c.id} contact={c} canManage={canManage} />
          ))}
        </ul>
      )}

      <AccountContactDialog accountId={accountId} open={addOpen} onOpenChange={setAddOpen} />
    </Panel>
  )
}
