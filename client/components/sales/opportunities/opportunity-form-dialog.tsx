"use client"

/**
 * New and Edit Opportunity (owner, 2027-01-02). It asks only what a seller can
 * know on day one and what the app uses later. Networking and Software ask
 * different questions; Edit has the same ones, filled in. The rules are in
 * form/form-state.ts.
 *
 * The owner rule: whoever runs an Opportunity must already be able to open its
 * account. Choosing somebody who cannot offers to add them in the same action.
 */

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { getAccountProfile, getSalesAccount, listChallenges, listContacts, listSalesEligibleEmployees } from "@/lib/api/sales/accounts"
import { listMeetings } from "@/lib/api/sales/meetings"
import { createOpportunity, listModuleTemplates, updateOpportunity } from "@/lib/api/sales/opportunities"
import { invalidateOpportunity, salesKeys } from "@/lib/api/sales/keys"
import { TRACK_LABEL } from "@/lib/api/sales/stages"
import { freeChallenges } from "@/lib/challenges"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound, useDraftState, useRestoredDraft } from "@/lib/drafts"
import { todayIso } from "@/lib/quotes"
import { salesRoleFlags } from "@/lib/sales-role"
import type { OpportunityDetail, OpportunitySummary, SalesAccountSummary, SalesEligibleEmployee, SalesTrack } from "@/lib/api/types"
import { DraftNotice } from "@/components/dashboard/draft-notice"
import { CheckboxField, DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { AppDialogBody, AppDialogFooter, AppDialogForm, AppDialogFrame, AppDialogHeader, AppDialogRoot } from "@/components/ds/app-dialog"
import { Heading } from "@/components/ds/heading"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { RetryNote } from "@/components/sales/shared/panel"
import { meetingWhen, taka } from "@/components/sales/shared/sales-shared"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { changedBody, EMPTY_FORM, fieldsOf, nameOf, NEW_NEED, newBody, problemOf, type BuyWhen, type OpportunityFields, type Problem } from "./form/form-state"
import { NetworkingQuestions, SoftwareQuestions } from "./form/questions"
import { newRow, RowsEditor } from "./form/rows-editor"

const NONE = "none"
const TRACK_CHOICES = (["NETWORKING", "SOFTWARE_DEVELOPMENT"] as SalesTrack[]).map((value) => ({ value, label: TRACK_LABEL[value] }))
const BUY_CHOICES: { value: BuyWhen; label: string }[] = [
  { value: "UNKNOWN", label: "Not known yet" }, { value: "MONTH", label: "This month" }, { value: "QUARTER", label: "This quarter" },
  { value: "NEXT_QUARTER", label: "Next quarter" }, { value: "DAY", label: "Pick a day" },
]
const PRICE_CHOICES = [{ value: "no", label: "Not yet" }, { value: "yes", label: "I have an estimate" }] as const
const NOBODY_ON_ACCOUNT = "Nobody on this account can run an Opportunity right now. A Sales Admin can give the account a new owner or add a collaborator."

interface Starts {
  /** Made from a meeting: the name starts as its title, and it is where the Opportunity came from. */
  fromMeeting?: { id: string; title: string }
  /** From somewhere else, like a green Heatmap row. */
  suggestedName?: string
  /** Started for one of the account's challenges. */
  forChallengeId?: string
  /** Called with the new one in place of opening it, so an editor with unsaved work is not left behind. */
  onCreated?: (deal: OpportunitySummary) => void
}

export function OpportunityFormDialog({ accountId, deal, open, onOpenChange, ...starts }: Starts & {
  accountId: string
  /** Present to edit this one; absent to make a new one. */
  deal?: OpportunityDetail
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Only a new Opportunity keeps a draft. An edit starts from what is saved.
  const draftKey = deal ? null : `opportunity-new-2:${[accountId, starts.fromMeeting?.id, starts.suggestedName, starts.forChallengeId].join("|")}`
  const draft = useDraftRound(draftKey ?? "")
  return (
    <AppDialogRoot open={open} onOpenChange={onOpenChange}>
      <AppDialogFrame size="lg">
        <AppDialogHeader title={deal ? `Edit ${deal.serial}` : "New opportunity"} />
        {open ? <Loaded key={`${deal?.id ?? accountId}:${draft.round}`} draftKey={draftKey} onStartAgain={draft.startAgain} accountId={accountId} deal={deal} starts={starts} onDone={() => onOpenChange(false)} /> : null}
      </AppDialogFrame>
    </AppDialogRoot>
  )
}

interface FormProps {
  draftKey: string | null
  onStartAgain: () => void
  deal?: OpportunityDetail
  starts: Starts
  onDone: () => void
}

/** Loads what the fields start from, so they never start from nothing. */
function Loaded({ accountId, ...form }: FormProps & { accountId: string }) {
  const { accessToken, user } = useSession()
  // Only a lead may list everybody who could own one. A Sales User chooses among the people on the account.
  const canAddPeople = salesRoleFlags(user).isLead
  const account = useQuery({ queryKey: salesKeys.account(accountId), queryFn: () => getSalesAccount(accessToken!, accountId), enabled: !!accessToken })
  const eligible = useQuery({ queryKey: ["sales", "eligible-employees"], queryFn: () => listSalesEligibleEmployees(accessToken!), enabled: !!accessToken && canAddPeople })

  if (account.isError) return <AppDialogBody><RetryNote onRetry={() => void account.refetch()}>{toMessage(account.error)}</RetryNote></AppDialogBody>
  // A switched-off query stays pending for ever, so a Sales User must not wait for it.
  if (!account.data || (canAddPeople && eligible.isPending)) {
    return (
      <AppDialogBody>
        <div className="grid gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
      </AppDialogBody>
    )
  }
  return (
    <OpportunityForm
      {...form}
      account={account.data}
      canAddPeople={canAddPeople}
      people={canAddPeople ? (eligible.data ?? []) : peopleOnAccount(account.data)}
      onRetryPeople={eligible.isError ? () => void eligible.refetch() : null}
    />
  )
}

/** The owner first, unless they can no longer work the account: the server would refuse them. */
function peopleOnAccount(account: SalesAccountSummary): SalesEligibleEmployee[] {
  const owner = account.ownerActive ? [{ id: account.ownerEmployeeId, fullName: account.ownerName, designation: "Account owner" }] : []
  return [...owner, ...account.assignees.filter((a) => a.id !== account.ownerEmployeeId).map((a) => ({ id: a.id, fullName: a.fullName, designation: "Collaborator" }))]
}

function OpportunityForm({ draftKey, onStartAgain, deal, starts, onDone, account, canAddPeople, people, onRetryPeople }: FormProps & {
  account: SalesAccountSummary
  canAddPeople: boolean
  people: SalesEligibleEmployee[]
  onRetryPeople: (() => void) | null
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const router = useRouter()
  const { can } = useSalesPermissions()
  const today = todayIso()
  const mode = deal ? "edit" : "new"
  const ownerCanRun = people.some((p) => p.id === account.ownerEmployeeId)

  const restored = useRestoredDraft(draftKey)
  const [typed, setFields] = useDraftState<OpportunityFields>(draftKey, "fields", deal ? fieldsOf(deal) : {
    ...EMPTY_FORM,
    name: starts.fromMeeting?.title ?? starts.suggestedName ?? null,
    needId: starts.forChallengeId ?? "",
    meetingId: starts.fromMeeting?.id ?? "",
    ownerId: ownerCanRun ? account.ownerEmployeeId : "",
  })
  const challenges = useQuery({ queryKey: salesKeys.accountChallenges(account.id), queryFn: () => listChallenges(accessToken!, account.id), enabled: !!accessToken })
  // With no challenge to pick from, go straight to writing one.
  const mustWrite = !deal && !typed.needId && !challenges.isPending && freeChallenges(challenges.data ?? []).length === 0
  const fields = mustWrite ? { ...typed, needId: NEW_NEED } : typed
  const [addAssignment, setAddAssignment] = useState(false)
  const [more, setMore] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const set = (change: Partial<OpportunityFields>) => {
    setProblem(null)
    setFields((f) => ({ ...f, ...change }))
  }
  const setBrief = (change: Partial<OpportunityFields["brief"]>) => set({ brief: { ...fields.brief, ...change } })
  const isSoftware = fields.track === "SOFTWARE_DEVELOPMENT"

  const contacts = useQuery({ queryKey: salesKeys.accountContacts(account.id), queryFn: () => listContacts(accessToken!, account.id), enabled: !!accessToken })
  const profile = useQuery({ queryKey: salesKeys.accountProfile(account.id), queryFn: () => getAccountProfile(accessToken!, account.id), enabled: !!accessToken && isSoftware })
  const templates = useQuery({ queryKey: salesKeys.moduleTemplates(), queryFn: () => listModuleTemplates(accessToken!), enabled: !!accessToken && isSoftware && !deal })
  const meetings = useQuery({ queryKey: salesKeys.meetings({ salesAccountId: account.id }), queryFn: () => listMeetings(accessToken!, { salesAccountId: account.id }), enabled: !!accessToken && more })

  const answers = profile.data?.groups.flatMap((g) => g.questions) ?? []
  const said = (key: string) => answers.find((q) => q.key === key)?.answer ?? null

  // The one it has stays on offer, even when it is solved or the list did not load.
  const needs = freeChallenges(challenges.data ?? [], fields.needId).map((c) => ({ value: c.id, label: c.text }))
  if (deal?.need?.challengeId && !needs.some((n) => n.value === deal.need!.challengeId)) needs.unshift({ value: deal.need.challengeId, label: deal.need.text })

  const ownerChanged = fields.ownerId !== deal?.ownerEmployeeId
  const onAccount = fields.ownerId === account.ownerEmployeeId || account.assignees.some((a) => a.id === fields.ownerId)
  const needsAssignment = !!fields.ownerId && ownerChanged && !onAccount
  const ownerName = people.find((p) => p.id === fields.ownerId)?.fullName ?? (fields.ownerId === deal?.ownerEmployeeId ? deal?.ownerName : fields.ownerId === account.ownerEmployeeId ? account.ownerName : undefined)

  // The server refuses a change of type once there is work on it.
  const typeLock = deal && (deal.status !== "ONGOING" || deal.lines.length > 0 || deal.handedOverFrom || deal.handedOverTo || deal.offeredOn)
    ? "Fixed, because it has products or modules, a quote, is closed, or was handed over."
    : null
  const isQuoted = (deal?.quotes.length ?? 0) > 0

  const save = useMutation({
    mutationFn: async (): Promise<OpportunitySummary | null> => {
      const extra = needsAssignment ? { addAssignment: true } : {}
      if (!deal) return createOpportunity(accessToken!, { ...newBody(fields, account.id, today), ...extra })
      const body = changedBody(deal, fields, today)
      if (body) await updateOpportunity(accessToken!, deal.id, { ...body, ...extra })
      return null
    },
    onSuccess: (created) => {
      if (draftKey) clearDraft(draftKey)
      invalidateOpportunity(queryClient)
      // The need can be a new challenge, and the owner a new collaborator.
      void queryClient.invalidateQueries({ queryKey: ["sales", "accounts"] })
      onDone()
      if (!created) return
      if (starts.onCreated) starts.onCreated(created)
      else router.push(`/sales/opportunities/${created.id}`)
    },
  })

  function stop(next: Problem) {
    setProblem(next)
    if (["owner", "add-owner"].includes(next.field)) setMore(true)
    // After this draw, since the field may have just opened.
    requestAnimationFrame(() => {
      const el = document.getElementById(`opp-${next.field}`)
      el?.scrollIntoView({ block: "center" })
      el?.focus({ preventScroll: true })
    })
  }

  function submit() {
    save.reset()
    const found = problemOf(fields, mode, deal ? fieldsOf(deal) : undefined)
    if (found) return stop(found)
    if (!fields.ownerId && !onRetryPeople) return stop({ field: "owner", text: people.length === 0 ? NOBODY_ON_ACCOUNT : "Choose who will run this Opportunity." })
    if (needsAssignment && !addAssignment) return stop({ field: "add-owner", text: `${ownerName ?? "That person"} is not on ${account.name} yet. Tick "Also add them to this account", or choose somebody already on it.` })
    setProblem(null)
    save.mutate()
  }

  const error = problem?.text ?? (save.isError ? toMessage(save.error) : null)

  return (
    <AppDialogForm onSubmit={submit}>
      <AppDialogBody>
        <div className="grid gap-6">
          {restored ? <DraftNotice onStartAgain={onStartAgain} /> : null}

          <Part title="The need">
            {typeLock ? <Fixed label="What are we selling?" why={typeLock}>{TRACK_LABEL[fields.track]}</Fixed> : (
              <Field label="What are we selling?" hint={deal && fields.track !== deal.track ? "The answers about the other type will be removed when you save." : "The questions below change with this."}>
                <ChoiceChips label="What are we selling?" choices={TRACK_CHOICES} value={fields.track} onChange={(track) => (track === fields.track ? undefined : set({ track, rows: fields.otherRows, otherRows: fields.rows }))} />
              </Field>
            )}
            <div id="opp-need" tabIndex={-1} className="outline-none">
              <Field label={isSoftware ? "What must the app do for them?" : "What does the customer need?"} hint={challenges.isError ? "Their challenges did not load. Press Something new and write it." : undefined}>
                {challenges.isPending ? <Skeleton className="h-9 w-full" /> : (
                  <ChoiceChips label="The need" choices={[...needs, { value: NEW_NEED, label: "Something new" }]} value={fields.needId} onChange={(needId) => set({ needId })} />
                )}
              </Field>
            </div>
            {fields.needId === NEW_NEED ? (
              <Field label="Write the need" htmlFor="opp-need-text" hint="It is also saved in the account's Current challenges.">
                <Textarea id="opp-need-text" rows={2} maxLength={500} value={fields.needText} onChange={(e) => set({ needText: e.target.value })} placeholder={isSoftware ? "Stock is counted by hand and is often wrong" : "Mail goes down every week and staff lose half a day"} />
              </Field>
            ) : null}
          </Part>

          <Part title={isSoftware ? "The app" : "The equipment"}>
            {deal ? (
              deal.lines.length > 0 ? <Fixed label={isSoftware ? "Modules" : "Products"} why={`Change them in the ${isSoftware ? "Modules" : "Products"} tab.`}>{deal.lines.length}</Fixed> : null
            ) : can("opportunity.edit_products") ? (
              <div id="opp-rows" tabIndex={-1} className="outline-none">
                <Field label={isSoftware ? "Modules" : "Products"} hint={isSoftware ? "Optional. You can add the rest later." : "Optional. Brand, model and price come later."}>
                  {isSoftware && templates.data && templates.data.length > 0 && fields.rows.length === 0 ? (
                    <Select value="" onValueChange={(id) => {
                      const template = templates.data.find((t) => t.id === id)
                      if (template) set({ rows: template.modules.map((m) => newRow(m.name, m.description ?? undefined)) })
                    }}>
                      <SelectTrigger aria-label="Start from a template" className="w-full"><SelectValue>{() => "Start from a template"}</SelectValue></SelectTrigger>
                      <SelectContent>{templates.data.map((t) => <SelectItem key={t.id} value={t.id}>{t.name} ({t.modules.length})</SelectItem>)}</SelectContent>
                    </Select>
                  ) : null}
                  <RowsEditor kind={isSoftware ? "module" : "product"} rows={fields.rows} onChange={(rows) => set({ rows })} />
                </Field>
              </div>
            ) : null}
            {isSoftware ? <SoftwareQuestions brief={fields.brief} set={setBrief} said={{ inUse: said("softwareInUse"), wanted: said("softwareWanted") }} /> : <NetworkingQuestions brief={fields.brief} set={setBrief} />}
            <Field label="Name" htmlFor="opp-name" hint={fields.name === null ? `It fills itself in from the ${isSoftware ? "modules" : "products"}. You can change it.` : undefined}>
              <Input id="opp-name" maxLength={180} value={nameOf(fields)} onChange={(e) => set({ name: e.target.value })} placeholder={isSoftware ? "Stock and billing app" : "Firewall upgrade"} />
            </Field>
          </Part>

          <Part title="The people and the time">
            <Field label="Who are we talking to?" hint={contacts.isError ? "The contacts did not load. You can add them later." : contacts.data?.length === 0 ? "No contacts on this account yet. Add one in the account's Contacts tab." : "Optional. Choose one or more."}>
              {contacts.isPending ? <Skeleton className="h-9 w-full" /> : (
                <div role="group" aria-label="Who are we talking to?" className="grid gap-x-4 sm:grid-cols-2">
                  {(contacts.data ?? []).map((c) => (
                    <CheckboxField
                      key={c.id}
                      label={[c.name, c.isChampion ? "Champion" : null, c.isEconomicBuyer ? "Economic Buyer" : null].filter(Boolean).join(", ")}
                      checked={fields.contactIds.includes(c.id)}
                      onChange={(on) => set({ contactIds: on ? [...fields.contactIds, c.id] : fields.contactIds.filter((id) => id !== c.id) })}
                    />
                  ))}
                </div>
              )}
            </Field>
            <Field label="When do they want to buy?" hint="This is the tentative closing. It decides the quarter in the Funnel.">
              <ChoiceChips label="When do they want to buy?" choices={BUY_CHOICES} value={fields.buyWhen} onChange={(buyWhen) => set({ buyWhen })} />
            </Field>
            {fields.buyWhen === "DAY" ? <DayField id="opp-buy-on" label="Buying day" value={fields.buyOn} onChange={(buyOn) => set({ buyOn })} /> : null}
            {isSoftware ? <DayField id="opp-go-live" label="When must it go live?" hint="Optional." value={fields.brief.goLiveOn} onChange={(goLiveOn) => setBrief({ goLiveOn })} /> : null}
          </Part>

          {/* A closed Opportunity has no next step. */}
          {deal && deal.status !== "ONGOING" ? null : (
            <Part title="What happens next">
              <Field label="Next step" htmlFor="opp-next-step" hint="It is also in Tasks, for the person who runs this Opportunity.">
                <Input id="opp-next-step" maxLength={180} value={fields.nextStep} onChange={(e) => set({ nextStep: e.target.value })} placeholder="Visit them and ask what they need" />
              </Field>
              <div id="opp-next-step-day" tabIndex={-1} className="outline-none">
                <Field label="Do it by">
                  <DayChips id="opp-step-day" label="Do it by" today={today} direction="ahead" value={fields.nextStepDay} onChange={(nextStepDay) => set({ nextStepDay })} />
                </Field>
              </div>
            </Part>
          )}

          <Part title="Price">
            {isQuoted ? <Fixed label="Value" why="From the latest quote. Add a new quote to change it.">{taka(deal!.amount)}</Fixed> : (
              <>
                <Field label="Do you know the price?">
                  <ChoiceChips label="Do you know the price?" choices={PRICE_CHOICES} value={fields.hasPrice ? "yes" : "no"} onChange={(v) => set({ hasPrice: v === "yes" })} />
                </Field>
                {fields.hasPrice ? (
                  <Field label="Estimated value (৳)" htmlFor="opp-amount" hint="Use the number the customer gave you.">
                    <Input id="opp-amount" inputMode="decimal" value={fields.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="450000" className="sm:max-w-48" />
                  </Field>
                ) : null}
              </>
            )}
          </Part>

          <div className="grid gap-4">
            <Button type="button" variant="link" aria-expanded={more} onClick={() => setMore(!more)} className="justify-self-start p-0 text-caption font-bold">{more ? "Fewer details" : "More details"}</Button>
            {more ? (
              <>
                {onRetryPeople ? <RetryNote onRetry={onRetryPeople}>The list of owners did not load.{deal ? " The owner cannot be changed yet." : ` It will go to ${account.ownerName}.`}</RetryNote> : (
                  <Field label="Owner" htmlFor="opp-owner" hint={people.length === 0 ? NOBODY_ON_ACCOUNT : canAddPeople ? "Sales Users and Sales Managers only." : "Anybody already on this account can run it."}>
                    <Select value={fields.ownerId} disabled={people.length === 0} onValueChange={(v) => { set({ ownerId: v ?? "" }); setAddAssignment(false) }}>
                      <SelectTrigger id="opp-owner" className="w-full"><SelectValue>{() => ownerName ?? "Choose an owner"}</SelectValue></SelectTrigger>
                      <SelectContent>{people.map((p) => <SelectItem key={p.id} value={p.id}>{p.fullName} · {p.designation}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                )}
                {needsAssignment ? (
                  <div id="opp-add-owner" tabIndex={-1} className="grid gap-1.5 rounded-md border border-warning-line bg-warning-tint px-3 py-2 outline-none">
                    <p className="text-caption leading-relaxed text-warning">{ownerName ?? "This person"} is not on {account.name} yet, so they could not open this Opportunity. This gives them the whole account.</p>
                    <CheckboxField label="Also add them to this account" checked={addAssignment} onChange={setAddAssignment} />
                  </div>
                ) : null}
                {isQuoted ? null : <DayField id="opp-quote-on" label="Quote needed by" hint="Optional." value={fields.quoteOn} onChange={(quoteOn) => set({ quoteOn })} />}
                <Field label="From which meeting?" htmlFor="opp-meeting" hint={meetings.isError ? "The meetings did not load. Close this part and open it again." : meetings.isPending ? "Loading…" : "Optional."}>
                  <Select value={fields.meetingId || NONE} disabled={!meetings.data} onValueChange={(v) => set({ meetingId: !v || v === NONE ? "" : v })}>
                    <SelectTrigger id="opp-meeting" className="w-full min-w-0">
                      <SelectValue>{(v: string | null) => <span className="truncate">{[...(meetings.data?.items ?? []), ...(deal?.fromMeeting ? [deal.fromMeeting] : []), ...(starts.fromMeeting ? [starts.fromMeeting] : [])].find((m) => m.id === v)?.title ?? "Not from a meeting"}</span>}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not from a meeting</SelectItem>
                      {(meetings.data?.items ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.title}, {meetingWhen(m.scheduledAt)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                {deal && !isSoftware ? (
                  <Field label="OEM contact" htmlFor="opp-oem" hint="Optional. The person at the brand who helps with this Opportunity.">
                    <Input id="opp-oem" maxLength={160} value={fields.oemContact} onChange={(e) => set({ oemContact: e.target.value })} />
                  </Field>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </AppDialogBody>
      {/* Outside the scrolling part, so a long form still shows why it did not save. */}
      {error ? <div className="shrink-0 px-4 py-2"><FormError>{error}</FormError></div> : null}
      <AppDialogFooter>
        <DialogActions
          pending={save.isPending}
          submitLabel={deal ? "Save changes" : "Create opportunity"}
          disabled={false}
          onCancel={() => {
            // Cancel throws the draft away. A click outside keeps it.
            if (draftKey) clearDraft(draftKey)
            onDone()
          }}
          onSubmit={submit}
        />
      </AppDialogFooter>
    </AppDialogForm>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4">
      <Heading level="card">{title}</Heading>
      {children}
    </section>
  )
}

/** Something this form shows but does not change, and why. */
function Fixed({ label, why, children }: { label: string; why: string; children: ReactNode }) {
  return (
    <div className="text-caption">
      <p className="font-bold text-ink-body">{label}</p>
      <p className="mt-1 text-body-sm font-semibold tabular-nums">{children}</p>
      <p className="mt-0.5 text-ink-muted">{why}</p>
    </div>
  )
}

function DayField({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: string; onChange: (day: string) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className="sm:max-w-48" />
    </Field>
  )
}
