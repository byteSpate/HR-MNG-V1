"use client"

/**
 * A Sales Account's collaborators, inside the Edit Sales Account dialog. The
 * Owner and the collaborators can add people and ask for one to be removed,
 * which waits for a Sales Admin. A Sales Admin removes at once. Every change
 * waits in the draft until the dialog's Save changes button (owner, 2026-12-20),
 * except taking back a request, which is its own act. Buttons that the server
 * would refuse are hidden; the server is the real gate.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { cancelRemovalRequest, listCollaboratorOptions, listRemovalRequests } from "@/lib/api/sales/removals"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SalesAccountSummary, SalesRemovalRequest } from "@/lib/api/types"
import { PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import type { CollaboratorDraft, DraftPerson } from "@/components/sales/accounts/collaborator-draft"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Heading } from "@/components/ds/heading"
import { salesRoleFlags } from "@/lib/sales-role"

const SMALL = "h-auto rounded-md px-2.5 py-1 text-caption font-bold"

/** The newest request for each collaborator. The list is newest first. */
function latestByPerson(rows: SalesRemovalRequest[]): Map<string, SalesRemovalRequest> {
  const latest = new Map<string, SalesRemovalRequest>()
  for (const row of rows) if (!latest.has(row.employeeId)) latest.set(row.employeeId, row)
  return latest
}

export function CollaboratorsSection({
  account,
  draft,
  onDraft,
  picked,
  onPick,
}: {
  account: SalesAccountSummary
  draft: CollaboratorDraft
  onDraft: (next: CollaboratorDraft) => void
  /** Chosen in the list and not added yet. Save counts them as added. */
  picked: DraftPerson | null
  onPick: (person: DraftPerson | null) => void
}) {
  const { accessToken, user, status } = useSession()
  const queryClient = useQueryClient()
  const { can } = useSalesPermissions()
  const isAdmin = salesRoleFlags(user).isLead
  const mayWrite = isAdmin || (account.canManage && can("account.edit"))
  const isAuthed = status === "authenticated" && !!accessToken

  const requestsQuery = useQuery({
    queryKey: salesKeys.removals(account.id),
    queryFn: () => listRemovalRequests(accessToken!, { accountId: account.id }),
    enabled: isAuthed && mayWrite,
  })
  const optionsQuery = useQuery({
    queryKey: salesKeys.collaboratorOptions(account.id),
    queryFn: () => listCollaboratorOptions(accessToken!, account.id),
    enabled: isAuthed && mayWrite,
  })

  const cancel = useMutation({
    mutationFn: (id: string) => cancelRemovalRequest(accessToken!, id),
    onSuccess: () => {
      toast.success("The request is cancelled.")
      // The shared prefix, so both this Sales Account's list and the admin's
      // list refresh. `salesKeys.removals()` alone is a sibling, not a parent.
      void queryClient.invalidateQueries({ queryKey: ["sales", "removals"] })
      void queryClient.invalidateQueries({ queryKey: ["sales", "dashboard"] })
    },
  })

  const latest = latestByPerson(requestsQuery.data?.items ?? [])
  const added = new Set(draft.add.map((p) => p.id))
  const options = (optionsQuery.data ?? []).filter((o) => !added.has(o.id))

  return (
    <section className={`space-y-3 border-t pt-4 ${TONE.line}`} aria-labelledby="collaborators-heading">
      <div>
        <Heading level="label" id="collaborators-heading">
          Collaborators
        </Heading>
        <p className={`mt-1 text-caption leading-relaxed ${TONE.muted}`}>
          Collaborators can do the same work on this account as the Owner.
          {mayWrite ? " Changes here are saved when you press Save changes." : ""}
        </p>
      </div>
      {cancel.isError ? <PanelAlert>{toMessage(cancel.error)}</PanelAlert> : null}

      {account.assignees.length === 0 && draft.add.length === 0 ? (
        <p className={`text-body-sm ${TONE.muted}`}>This Sales Account has no collaborators yet.</p>
      ) : (
        <ul className="grid gap-2" data-testid="collaborator-list">
          {account.assignees.map((person) => {
            const request = latest.get(person.id)
            const waiting = request?.status === "PENDING" ? request : null
            const refused = request?.status === "REFUSED" ? request : null
            const removing = draft.remove.includes(person.id)
            return (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                <div className="min-w-0">
                  <span className="font-semibold">{person.fullName}</span>
                  {waiting ? <span className={`ml-2 text-caption ${TONE.muted}`}>Waiting for a Sales Admin</span> : null}
                  {removing ? (
                    <span className="ml-2 text-caption font-semibold text-warning">
                      {isAdmin ? "Will be removed" : "We will ask a Sales Manager or Sales Admin"}
                    </span>
                  ) : null}
                  {refused?.refusalReason && !removing ? (
                    <div className={`text-caption ${TONE.muted}`}>A Sales Admin said no: {refused.refusalReason}</div>
                  ) : null}
                </div>
                {waiting?.requestedByMe && mayWrite ? (
                  <Button type="button" variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate(waiting.id)} className={SMALL}>
                    Cancel the request
                  </Button>
                ) : null}
                {removing ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onDraft({ ...draft, remove: draft.remove.filter((id) => id !== person.id) })}
                    className={SMALL}
                  >
                    Undo
                  </Button>
                ) : mayWrite && (isAdmin || !waiting) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onDraft({ ...draft, remove: [...draft.remove, person.id] })}
                    className={SMALL}
                    aria-label={isAdmin ? `Remove ${person.fullName}` : `Ask to remove ${person.fullName}`}
                  >
                    {isAdmin ? "Remove" : "Ask to remove"}
                  </Button>
                ) : null}
              </li>
            )
          })}
          {draft.add.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <div className="min-w-0">
                <span className="font-semibold">{person.fullName}</span>
                <span className="ml-2 text-caption font-semibold text-success">Will be added</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onDraft({ ...draft, add: draft.add.filter((p) => p.id !== person.id) })}
                className={SMALL}
              >
                Undo
              </Button>
            </li>
          ))}
        </ul>
      )}

      {mayWrite ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={picked?.id ?? ""}
            onValueChange={(value) => {
              const person = options.find((o) => o.id === value)
              onPick(person ? { id: person.id, fullName: person.fullName } : null)
            }}
          >
            <SelectTrigger className="w-64" aria-label="Add a collaborator">
              <SelectValue>{() => picked?.fullName ?? "Choose a person to add"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.fullName}
                  {" - "}
                  {o.designation}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            disabled={!picked}
            onClick={() => {
              if (!picked) return
              onDraft({ ...draft, add: [...draft.add, picked] })
              onPick(null)
            }}
            className="h-auto rounded-md px-3.5 py-2 text-caption font-bold"
          >
            Add another
          </Button>
          {optionsQuery.isError ? (
            <span className="text-caption text-danger">This list could not be loaded. Close this box and try again.</span>
          ) : optionsQuery.isSuccess && options.length === 0 && !picked ? (
            <span className={`text-caption ${TONE.muted}`}>Nobody else can be added right now.</span>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
