"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine } from "@remixicon/react"

import { addChallenge, deleteChallenge, listChallenges, updateChallenge } from "@/lib/api/sales/accounts"
import { listOpportunities } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesChallenge } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { cn } from "@/lib/utils"
import { Field, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { OpportunityFormDialog } from "@/components/sales/opportunities/opportunity-form-dialog"
import { InlineBox, RowMenu } from "@/components/sales/shared/inline-box"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"
import { shortDay } from "@/components/sales/shared/sales-shared"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

const SMALL = "h-8 px-3 text-caption font-bold"
const NO_DEAL = "NONE"

function ChallengeForm({ accountId, challenge, pending, error, onSave, onCancel }: {
  accountId: string
  challenge?: SalesChallenge
  pending: boolean
  error: string | null
  onSave: (body: { text: string; opportunityId: string | null }) => void
  onCancel: () => void
}) {
  const { accessToken } = useSession()
  const [text, setText] = useState(challenge?.text ?? "")
  const [dealId, setDealId] = useState(challenge?.opportunity?.id ?? NO_DEAL)
  const deals = useQuery({
    queryKey: salesKeys.opportunities({ salesAccountId: accountId }),
    queryFn: () => listOpportunities(accessToken!, { salesAccountId: accountId }),
    enabled: !!accessToken,
  })
  // The one it already has stays on offer, even when the list has not loaded it.
  const choices = deals.data?.items.map((d) => ({ id: d.id, label: `${d.serial} · ${d.name}` })) ?? []
  const linked = challenge?.opportunity
  if (linked && !choices.some((c) => c.id === linked.id)) choices.unshift({ id: linked.id, label: `${linked.serial} · ${linked.name}` })
  const id = `challenge-${challenge?.id ?? "new"}`

  return (
    <InlineBox
      title={challenge ? "Edit this challenge" : "Add a challenge"}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel} className={SMALL}>Cancel</Button>
          <Button type="button" disabled={pending || text.trim().length < 3} onClick={() => onSave({ text: text.trim(), opportunityId: dealId === NO_DEAL ? null : dealId })} className={cn(SMALL, FILL.action)}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="What problem does the customer have?" htmlFor={id}>
          <Textarea id={id} rows={2} maxLength={500} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Example: Mail goes down every week and staff lose half a day" />
        </Field>
        <Field label="Being solved by" htmlFor={`${id}-deal`} hint={deals.isError ? "The Opportunities could not be loaded. You can save now and pick one later." : undefined}>
          <Select value={dealId} onValueChange={(v) => setDealId(v ?? NO_DEAL)}>
            <SelectTrigger id={`${id}-deal`} className="w-full">
              <SelectValue>{() => choices.find((c) => c.id === dealId)?.label ?? "No Opportunity yet"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_DEAL}>No Opportunity yet</SelectItem>
              {choices.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        {error ? <PanelAlert>{error}</PanelAlert> : null}
      </div>
    </InlineBox>
  )
}

function ChallengeRow({ challenge, accountId, canManage, onStart }: { challenge: SalesChallenge; accountId: string; canManage: boolean; onStart?: () => void }) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const [mode, setMode] = useState<"edit" | "delete" | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: salesKeys.account(accountId) })
  const change = useMutation({
    mutationFn: (body: Parameters<typeof updateChallenge>[2]) => updateChallenge(accessToken!, challenge.id, body),
    onSuccess: async () => {
      await refresh()
      setMode(null)
    },
  })
  const remove = useMutation({ mutationFn: () => deleteChallenge(accessToken!, challenge.id), onSuccess: () => refresh() })
  const solved = challenge.solvedAt !== null
  const open = (next: "edit" | "delete") => {
    change.reset()
    remove.reset()
    setMode(next)
  }

  return (
    <li className="border-b border-surface-sunken py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-body-sm font-semibold whitespace-pre-line [overflow-wrap:anywhere]", solved ? "text-ink-muted line-through" : "")}>{challenge.text}</p>
          <p className="mt-0.5 text-caption text-ink-muted">
            {challenge.createdByName ? `Noted by ${challenge.createdByName} · ` : ""}{shortDay(challenge.createdAt)}
            {challenge.solvedAt ? ` · Solved ${shortDay(challenge.solvedAt)}` : ""}
          </p>
          {challenge.opportunity ? (
            <p className="mt-1 text-caption text-ink-muted">
              {solved ? "Solved by " : "Being solved by "}
              <Link href={`/sales/opportunities/${challenge.opportunity.id}`} className="font-bold text-action-ink underline underline-offset-2">{challenge.opportunity.name}</Link>
            </p>
          ) : challenge.opportunityHidden ? (
            <p className="mt-1 text-caption text-ink-muted">An Opportunity is working on this.</p>
          ) : solved ? null : (
            <p className="mt-1 text-caption font-semibold text-warning">
              No Opportunity yet.{" "}
              {onStart ? <button type="button" onClick={onStart} className="cursor-pointer font-bold underline underline-offset-2 pointer-coarse:py-2">Start one for this</button> : null}
            </p>
          )}
        </div>
        {canManage ? (
          <RowMenu
            label={`Actions for: ${challenge.text.slice(0, 60)}`}
            choices={[
              { label: "Edit", onSelect: () => open("edit") },
              { label: solved ? "Mark as open again" : "Mark solved", onSelect: () => change.mutate({ solved: !solved }) },
              { label: "Delete", danger: true, onSelect: () => open("delete") },
            ]}
          />
        ) : null}
      </div>
      {change.isError && mode !== "edit" ? <div className="mt-2"><PanelAlert>{toMessage(change.error)}</PanelAlert></div> : null}
      {mode === "edit" ? (
        <div className="mt-3">
          <ChallengeForm accountId={accountId} challenge={challenge} pending={change.isPending} error={change.isError ? toMessage(change.error) : null} onSave={(body) => change.mutate(body)} onCancel={() => setMode(null)} />
        </div>
      ) : null}
      {mode === "delete" ? (
        <div className="mt-3">
          <InlineBox
            tone="danger"
            title="Delete this challenge?"
            description="Use this for one saved by mistake. If the problem went away, choose Mark solved."
            footer={
              <>
                <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setMode(null)} className={SMALL}>Keep it</Button>
                <Button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={cn(SMALL, FILL.danger)}>{remove.isPending ? "Deleting…" : "Delete"}</Button>
              </>
            }
          >
            {remove.isError ? <PanelAlert>{toMessage(remove.error)}</PanelAlert> : null}
          </InlineBox>
        </div>
      ) : null}
    </li>
  )
}

/**
 * What the customer struggles with today (owner, 2026-12-31). Each problem can
 * name the Opportunity that is meant to solve it, so the ones nobody is
 * selling to stand out.
 */
export function AccountChallengesPanel({ accountId, canManage }: { accountId: string; canManage: boolean }) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const { can } = useSalesPermissions()
  const [adding, setAdding] = useState(false)
  const [starting, setStarting] = useState<SalesChallenge | null>(null)
  const query = useQuery({
    queryKey: salesKeys.accountChallenges(accountId),
    queryFn: () => listChallenges(accessToken!, accountId),
    enabled: !!accessToken,
  })
  const add = useMutation({
    mutationFn: (body: { text: string; opportunityId: string | null }) => addChallenge(accessToken!, accountId, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: salesKeys.account(accountId) })
      setAdding(false)
    },
  })
  // The new Opportunity is put on the challenge it was started for, then opened.
  const link = useMutation({
    mutationFn: ({ id, dealId }: { id: string; dealId: string }) => updateChallenge(accessToken!, id, { opportunityId: dealId }),
    onSettled: (_data, _err, { dealId }) => router.push(`/sales/opportunities/${dealId}`),
  })

  if (query.isPending) return <PanelSkeleton />
  if (query.isError) return <PanelError onRetry={() => query.refetch()} />
  const openCount = query.data.filter((c) => !c.solvedAt).length

  return (
    <Panel>
      <PanelHeading
        title={openCount > 0 ? `Current challenges (${openCount})` : "Current challenges"}
        action={
          canManage && !adding ? (
            <Button type="button" variant="outline" onClick={() => { add.reset(); setAdding(true) }} className={cn(SMALL, "gap-1.5")}>
              <RiAddLine className="size-3.5" aria-hidden />
              Add a challenge
            </Button>
          ) : undefined
        }
      />
      {adding ? <ChallengeForm accountId={accountId} pending={add.isPending} error={add.isError ? toMessage(add.error) : null} onSave={(body) => add.mutate(body)} onCancel={() => setAdding(false)} /> : null}
      {query.data.length === 0 ? (
        adding ? null : (
          <p className="text-caption leading-relaxed text-ink-muted">
            {canManage ? "None written yet. Write the problems the customer has today, in their own words. They show what to sell next." : "None written yet."}
          </p>
        )
      ) : (
        <ul>
          {query.data.map((c) => (
            <ChallengeRow key={c.id} challenge={c} accountId={accountId} canManage={canManage} onStart={canManage && can("opportunity.create") ? () => setStarting(c) : undefined} />
          ))}
        </ul>
      )}
      <OpportunityFormDialog
        accountId={accountId}
        open={!!starting}
        onOpenChange={(open) => (open ? undefined : setStarting(null))}
        suggestedName={starting?.text.slice(0, 120)}
        onCreated={(deal) => {
          if (starting) link.mutate({ id: starting.id, dealId: deal.id })
          setStarting(null)
        }}
      />
    </Panel>
  )
}
