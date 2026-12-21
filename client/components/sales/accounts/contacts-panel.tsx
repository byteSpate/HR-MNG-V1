"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiPhoneLine, RiStarFill } from "@remixicon/react"

import { toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ContactForm } from "@/components/sales/contacts/contact-form"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { addContact, listContacts } from "@/lib/api/sales/accounts"
import type { CreateSalesContactBody, SalesContactSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound } from "@/lib/drafts"
import { roleLabels } from "@/lib/help/contact-roles"

function ContactRow({ contact, delayMs }: { contact: SalesContactSummary; delayMs: number }) {
  return (
    <li className="rise-in border-b border-surface-sunken py-2.5 last:border-b-0" style={{ animationDelay: `${delayMs}ms` }}>
      <div className="flex items-center gap-1.5">
        {contact.isPrimary ? <RiStarFill className="size-3.5 shrink-0 text-warning" aria-label="Main contact" /> : null}
        <span className="truncate text-body-sm font-semibold">{contact.name}</span>
      </div>
      {contact.designation ? <div className="truncate text-caption text-ink-muted">{contact.designation}</div> : null}
      {roleLabels(contact).length ? (
        <div className="mt-1 flex flex-wrap gap-1">{roleLabels(contact).map((label) => <Tag key={label} label={label} tone="neutral" />)}</div>
      ) : null}
      {contact.phone ? (
        <div className="mt-1 flex items-center gap-1.5 text-caption text-ink-soft">
          <RiPhoneLine className="size-3 shrink-0 text-ink-muted" aria-hidden />
          {contact.phone}
        </div>
      ) : null}
    </li>
  )
}

export function ContactsPanel({ accountId, canManage }: { accountId: string; canManage: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const addDraftKey = `contact-add:${accountId}`
  const addDraft = useDraftRound(addDraftKey)

  const contactsQuery = useQuery({
    queryKey: ["sales", "accounts", accountId, "contacts"],
    queryFn: () => listContacts(accessToken!, accountId),
    enabled: !!accessToken,
  })

  const addMutation = useMutation({
    mutationFn: (body: CreateSalesContactBody) => addContact(accessToken!, accountId, body),
    onSuccess: () => {
      clearDraft(addDraftKey)
      setAddOpen(false)
      queryClient.invalidateQueries({ queryKey: ["sales"] })
    },
    onError: (err) => setFormError(toMessage(err)),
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
              <Link href={`/sales/contacts?accountId=${accountId}`} className="text-caption font-bold underline">
                Manage in Contacts
              </Link>
              <Button
                onClick={() => {
                  setFormError(null)
                  setAddOpen(true)
                }}
                className="h-auto rounded-md bg-action px-2.5 py-1.5 text-caption font-bold text-on-dark hover:bg-action-hover"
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
          {contacts.map((c, i) => (
            <ContactRow key={c.id} contact={c} delayMs={Math.min(i, 8) * 24} />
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
                  isChampion: v.isChampion,
                  isEconomicBuyer: v.isEconomicBuyer,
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
    </Panel>
  )
}
