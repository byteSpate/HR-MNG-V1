"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { toMessage } from "@/components/dashboard/record-kit"
import { ContactForm } from "@/components/sales/contacts/contact-form"
import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { addContact } from "@/lib/api/sales/accounts"
import type { SalesAccountSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"

/** Add from the Contacts page: pick the account first, then the person. */
export function AddContactDialog({ accounts, onClose }: { accounts: SalesAccountSummary[]; onClose: () => void }) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const [accountId, setAccountId] = useState("")
  const [chosen, setChosen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = useMutation({
    mutationFn: (body: Parameters<typeof addContact>[2]) => addContact(accessToken!, accountId, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["sales"] })
      onClose()
    },
    onError: (err) => setError(toMessage(err)),
  })
  const name = accounts.find((a) => a.id === accountId)?.name

  return (
    <AppDialog open title="Add a contact" description={chosen ? name : "Choose the account first."} onOpenChange={(open) => !open && onClose()}>
      {chosen ? (
        <ContactForm
          idPrefix="contact-new"
          draftKey={null}
          submitLabel="Add contact"
          pending={add.isPending}
          error={error}
          onError={setError}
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
          onCancel={onClose}
        />
      ) : (
        <div className="space-y-3">
          <label htmlFor="contact-account" className="text-body-sm font-semibold">Account</label>
          <select
            id="contact-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:ring-2 focus:ring-ink/20 focus:outline-none"
          >
            <option value="">Choose an account</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <Button type="button" disabled={!accountId} onClick={() => setChosen(true)}>Next</Button>
        </div>
      )}
    </AppDialog>
  )
}
