"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { ConfirmDialog, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ContactForm } from "@/components/sales/contacts/contact-form"
import { CONTACT_STATUS_LABEL, CONTACT_STATUS_TONE } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { deleteContact, setContactStatus, setPrimaryContact, updateContact } from "@/lib/api/sales/accounts"
import type { ContactDirectoryRow, SalesContactStatus } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { CONTACT_ROLE_HELP, type ContactRoleKey } from "@/lib/help/contact-roles"

function Detail({ label, value }: { label: string; value: string | null }) {
  return value ? (
    <div>
      <dt className="text-caption font-bold text-ink-muted">{label}</dt>
      <dd className="text-body-sm break-words whitespace-pre-wrap">{value}</dd>
    </div>
  ) : null
}

/** Everything about one person, with the actions for people who work the account. */
export function ContactSidePanel({
  contact, onClose, onDeleted,
}: {
  contact: ContactDirectoryRow
  onClose: () => void
  onDeleted: () => void
}) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: ["sales"] })
  const options = {
    onMutate: () => setError(null),
    onSuccess: () => refresh(),
    onError: (err: unknown) => setError(toMessage(err)),
  }

  const edit = useMutation({
    mutationFn: (body: Parameters<typeof updateContact>[2]) => updateContact(accessToken!, contact.id, body),
    ...options,
    onSuccess: async () => {
      setEditing(false)
      await refresh()
    },
  })
  const primary = useMutation({ mutationFn: () => setPrimaryContact(accessToken!, contact.id), ...options })
  const status = useMutation({
    mutationFn: (next: SalesContactStatus) => setContactStatus(accessToken!, contact.id, { status: next }),
    ...options,
  })
  const remove = useMutation({
    mutationFn: () => deleteContact(accessToken!, contact.id),
    onMutate: () => setError(null),
    onSuccess: async () => {
      setConfirming(false)
      await refresh()
      onDeleted()
    },
    onError: (err: unknown) => {
      setConfirming(false)
      setError(toMessage(err))
    },
  })

  const roles = ([
    contact.isChampion && "CHAMPION",
    contact.isEconomicBuyer && "ECONOMIC_BUYER",
  ].filter(Boolean)) as ContactRoleKey[]

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{contact.name}</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          {error ? <PanelAlert>{error}</PanelAlert> : null}
          {editing ? (
            <ContactForm
              idPrefix="contact-panel"
              draftKey={null}
              initial={contact}
              submitLabel="Save changes"
              pending={edit.isPending}
              error={error}
              onError={setError}
              onSubmit={(v) =>
                edit.mutate({
                  name: v.name,
                  designation: v.designation || null,
                  phone: v.phone,
                  otherPhones: v.otherPhones,
                  email: v.email || null,
                  isChampion: v.isChampion,
                  isEconomicBuyer: v.isEconomicBuyer,
                })
              }
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Tag label={CONTACT_STATUS_LABEL[contact.status]} tone={CONTACT_STATUS_TONE[contact.status]} />
                {contact.isPrimary ? <Tag label="Main contact" tone="neutral" /> : null}
              </div>
              {roles.map((role) => (
                <div key={role}>
                  <Tag label={CONTACT_ROLE_HELP[role].label} tone="neutral" />
                  <p className="mt-1 text-caption text-ink-muted">{CONTACT_ROLE_HELP[role].short}</p>
                </div>
              ))}
              <dl className="space-y-2">
                <Detail label="Job title" value={contact.designation} />
                <Detail label="Phone" value={[contact.phone, ...contact.otherPhones].filter(Boolean).join(", ") || null} />
                <Detail label="Email" value={contact.email} />
                <Detail label="Verified on" value={contact.verifiedAt ? contact.verifiedAt.slice(0, 10) : null} />
                <Detail label="Note" value={contact.note} />
                <Detail label="Account" value={contact.accountName} />
              </dl>
              <Link className="text-body-sm font-semibold underline" href={`/sales/accounts/${contact.accountId}?tab=contacts`}>
                Open the account
              </Link>
              {contact.canManage ? (
                <div className="space-y-3 border-t border-line pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => { setError(null); setEditing(true) }}>Edit</Button>
                    {contact.isPrimary ? null : (
                      <Button type="button" variant="outline" disabled={primary.isPending} onClick={() => primary.mutate()}>
                        Make main contact
                      </Button>
                    )}
                    <Button type="button" variant="outline" onClick={() => setConfirming(true)}>Delete</Button>
                  </div>
                  <label className="flex items-center gap-2 text-caption font-semibold">
                    Status
                    <select
                      value={contact.status}
                      disabled={status.isPending}
                      onChange={(e) => status.mutate(e.target.value as SalesContactStatus)}
                      className="h-9 rounded-md border border-line bg-surface px-2 text-body-sm"
                    >
                      {(Object.keys(CONTACT_STATUS_LABEL) as SalesContactStatus[]).map((s) => (
                        <option key={s} value={s}>{CONTACT_STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
      <ConfirmDialog
        open={confirming}
        title={`Delete ${contact.name}?`}
        body="They will leave all lists. Old meetings will still show their name."
        confirmLabel="Delete"
        pending={remove.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => remove.mutate()}
      />
    </Sheet>
  )
}
