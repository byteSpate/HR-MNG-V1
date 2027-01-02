"use client"

import { useState } from "react"
import Link from "next/link"
import { BackLink } from "@/components/sales/shared/back-link"
import { useQuery } from "@tanstack/react-query"
import {
  RiBox3Line,
  RiCalendar2Line,
  RiChat3Line,
  RiErrorWarningLine,
  RiEyeLine,
  RiFileTextLine,
  RiFlagLine,
  RiFolder3Line,
  RiHistoryLine,
  RiMoneyDollarCircleLine,
  RiRouteLine,
  RiTaskLine,
} from "@remixicon/react"

import { getOpportunity, getOpportunityOverview } from "@/lib/api/sales/opportunities"
import { listTasks } from "@/lib/api/sales/tasks"
import { quarterOf } from "@/lib/stage-dates"
import type { OpportunityDetail as OpportunityDetailData } from "@/lib/api/types"
import { dayOfMoment, dayText } from "@/lib/day"
import { todayIso } from "@/lib/quotes"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { Tag } from "@/components/dashboard/tag"
import { toMessage } from "@/components/dashboard/record-kit"
import { OPPORTUNITY_STATUS_LABEL, OPPORTUNITY_STATUS_TONE, STAGE_LABEL, daysSince, taka } from "@/components/sales/shared/sales-shared"
import { MeetingsPanel, TasksPanel } from "@/components/sales/shared/plan-panels"
import { MoneySection } from "@/components/money/money-section"
import { PaymentsTable } from "@/components/sales/payments/payments-table"
import { CommentPanel } from "@/components/sales/shared/comment-panel"
import { OpportunityFormDialog } from "@/components/sales/opportunities/opportunity-form-dialog"
import { DeleteOpportunityButton } from "@/components/sales/opportunities/delete-opportunity-button"
import { HandOverDialog } from "@/components/sales/opportunities/handover-dialog"
import { FactStrip, type StripFact } from "@/components/sales/shared/fact-strip"
import { OpportunityAboutPanel } from "@/components/sales/opportunities/about-panel"
import { DayBox, FactRow, NeedFact, NextStepFact } from "@/components/sales/shared/deal-facts"
import { dueWords } from "@/components/sales/tasks/day-plan"
import { RecordTabs } from "@/components/sales/shared/record-tabs"
import { WorkflowPanel } from "@/components/sales/opportunities/workflow-panel"
import { QuotesPanel } from "@/components/sales/opportunities/quotes-panel"
import { StatusPanel } from "@/components/sales/opportunities/status-panel"
import { LinesPanel, marginWords } from "@/components/sales/opportunities/lines-panel"
import { OpportunityProjectPanel } from "@/components/sales/opportunities/opportunity-project-panel"
import { DocumentsPanel } from "@/components/sales/opportunities/documents-panel"
import { OpportunityTimelinePanel } from "@/components/sales/opportunities/opportunity-timeline-panel"
import { OpportunityHistoryPanel } from "@/components/sales/opportunities/opportunity-history-panel"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Heading } from "@/components/ds/heading"
import { salesRoleFlags } from "@/lib/sales-role"

type DealTab = "workflow" | "status" | "products" | "money" | "project" | "documents" | "meetings" | "tasks" | "comments" | "timeline"

/** The four numbers people look for first. No price and no margin are words, never ৳0. */
function factsOf(deal: OpportunityDetailData, onChangeClosing?: () => void): StripFact[] {
  const open = deal.status === "ONGOING"
  const closeIn = deal.expectedCloseDate ? Math.round((Date.parse(deal.expectedCloseDate.slice(0, 10)) - Date.parse(todayIso())) / 86_400_000) : null
  const days = daysSince(deal.stageChangedAt)
  const inDays = (n: number) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 0 ? `In ${n} days` : `${-n} ${n === -1 ? "day" : "days"} ago`)
  return [
    { label: "Value", value: taka(deal.amount), sub: deal.quotes.length > 0 ? "From the latest quote" : "No quote yet", tone: deal.amount === null ? "muted" : undefined },
    { label: "Margin", value: deal.marginAmount === null ? "No margin yet" : marginWords(deal.marginAmount), sub: deal.unmarginedLineCount > 0 && deal.marginAmount !== null ? `Not counting ${deal.unmarginedLineCount} with no margin` : undefined, tone: deal.marginAmount === null ? "muted" : undefined },
    { label: "Tentative closing", value: deal.expectedCloseDate ? dayText(deal.expectedCloseDate) : "Not set",
      sub: deal.expectedCloseDate ? [quarterOf(deal.expectedCloseDate), open && closeIn !== null ? inDays(closeIn) : null].filter(Boolean).join(" · ") : undefined,
      action: onChangeClosing ? <Button type="button" variant="link" onClick={onChangeClosing} className="h-7 p-0 text-caption font-bold">{deal.expectedCloseDate ? "Change day" : "Add a day"}</Button> : undefined, tone: closeIn === null ? "muted" : open && closeIn < 0 ? "danger" : undefined },
    open
      ? { label: "In this stage", value: `${days} ${days === 1 ? "day" : "days"}`, sub: STAGE_LABEL[deal.stage] }
      : { label: `${OPPORTUNITY_STATUS_LABEL[deal.status]} on`, value: deal.closedAt ? dayOfMoment(deal.closedAt) : "Not set", sub: `At ${STAGE_LABEL[deal.stage]}` },
  ]
}

/**
 * The Opportunity page: a header card, then one tab per area (spec 2026-09-28
 * §1.2). The open tab lives in `?tab=`, so a link to an Opportunity opens the
 * tab the sender meant and a link with no `?tab` still opens the first one.
 * The Money tab only exists once the Opportunity is Won, because before that
 * there is no money to record.
 */
export function OpportunityDetail({ opportunityId, initialTab }: { opportunityId: string; initialTab: string | null }) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken
  const isSalesAdmin = salesRoleFlags(user).isAdmin
  // A Sales Admin can switch single actions off for Sales Users. For looks
  // only: the server refuses the action either way.
  const { can } = useSalesPermissions()

  const query = useQuery({
    queryKey: salesKeys.opportunity(opportunityId),
    queryFn: () => getOpportunity(accessToken!, opportunityId),
    enabled: isAuthed,
  })

  const overviewQuery = useQuery({
    queryKey: salesKeys.opportunityOverview(opportunityId),
    queryFn: () => getOpportunityOverview(accessToken!, opportunityId),
    enabled: isAuthed,
  })
  const counts = overviewQuery.data?.counts
  const [wanted, setWanted] = useState<{ tab: DealTab } | null>(null)

  const deal = query.data
  // Decided by the server, not re-derived here. A hub member can see a deal
  // on an account they do not work — the directory is shared — and only the
  // server knows which of the two this viewer is.
  const canManage = deal?.canManage ?? false
  // Starting a Project is the Opportunity Owner's or a Sales Admin's call.
  // The session carries no employee id, so the button is offered to anyone
  // who can change the Opportunity and the server refuses the rest, word for
  // word, on the Project tab.
  const canStart = canManage && can("project.start")
  // Won, Lost and Cancelled are final, so only an admin deletes one of those.
  const canDelete = canManage && can("opportunity.delete") && (deal?.status === "ONGOING" || isSalesAdmin)
  const [editOpen, setEditOpen] = useState(false)
  const [handOverOpen, setHandOverOpen] = useState(false)
  const [dayBox, setDayBox] = useState<"closing" | "quote" | null>(null)
  const isOpen = deal?.status === "ONGOING"
  // The Tasks tab's own list, so both show the same and it loads once.
  const tasksQuery = useQuery({
    queryKey: salesKeys.tasks({ opportunityId }),
    queryFn: () => listTasks(accessToken!, { opportunityId }),
    enabled: isAuthed && canManage && isOpen,
  })
  const takeOuts = (tasksQuery.data?.items ?? []).filter((t) => t.status === "PENDING" && (t.origin === "FUNNEL_MEETING" || t.origin === "TAKE_OUT"))

  return (
    <>
      <div className="pt-6 pb-4">
        <BackLink href="/sales/opportunities" label="Opportunities" />
      </div>

      {sessionStatus === "loading" || query.isPending ? (
        <div className="rounded-md border border-line bg-surface px-5 py-5">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="mt-2 h-3.5 w-72" />
        </div>
      ) : query.isError ? (
        <div className="rounded-md border border-line bg-surface px-5 py-8 text-center">
          <span className="mx-auto mb-2 flex size-9 items-center justify-center rounded-md bg-danger-tint text-danger">
            <RiErrorWarningLine className="size-5" aria-hidden />
          </span>
          {/* Verbatim: "does not exist, or is not yours" already says it. */}
          <p className="text-body-sm font-semibold text-danger">{toMessage(query.error)}</p>
        </div>
      ) : deal ? (
        <>
          <header>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-72">
                <Heading level="page" className="[overflow-wrap:anywhere]">{deal.name}</Heading>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-ink-muted">
                  <Tag label={OPPORTUNITY_STATUS_LABEL[deal.status]} tone={OPPORTUNITY_STATUS_TONE[deal.status]} />
                  {!canManage ? <Tag label="View only" tone="neutral" /> : null}
                  <span className="tabular-nums">{deal.serial}</span>
                  <Link href={`/sales/accounts/${deal.salesAccountId}`} className="font-semibold text-action-ink underline-offset-4 hover:underline pointer-coarse:py-2">
                    {deal.salesAccountName}
                  </Link>
                  <span>Owner: {deal.ownerName}</span>
                  {deal.oemAccountManager ? <span>OEM contact: {deal.oemAccountManager}</span> : null}
                  {/* The Hand-over link, whichever side of it this Opportunity is on
                      (spec §2.5). Exactly one is ever set. */}
                  {deal.handedOverTo ? (
                    <span>Software work: <Link href={`/sales/opportunities/${deal.handedOverTo.id}`} className="font-semibold hover:underline">{deal.handedOverTo.serial} {deal.handedOverTo.name}</Link></span>
                  ) : null}
                  {deal.handedOverFrom ? (
                    <span>Handed over from <Link href={`/sales/opportunities/${deal.handedOverFrom.id}`} className="font-semibold hover:underline">{deal.handedOverFrom.serial} {deal.handedOverFrom.name}</Link></span>
                  ) : null}
                </div>
              </div>
              {canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Offered only where it can work: a Networking Opportunity that has
                      said it needs software, and has not been handed over yet. */}
                  {can("opportunity.hand_over") && deal.track === "NETWORKING" && deal.softwareNeeded === true && !deal.handedOverTo ? (
                    <Button type="button" variant="outline" onClick={() => setHandOverOpen(true)} className="h-9 px-3 text-caption font-bold">
                      Hand software to the Software team
                    </Button>
                  ) : null}
                  <Button type="button" variant="outline" onClick={() => setEditOpen(true)} className="h-9 px-3 text-caption font-bold">Edit</Button>
                  {canDelete ? <DeleteOpportunityButton deal={deal} /> : null}
                </div>
              ) : null}
            </div>
            {!canManage ? (
              <p className="mt-3 flex items-start gap-1.5 text-caption leading-relaxed text-ink-muted">
                <RiEyeLine className="mt-px size-3.5 shrink-0" aria-hidden />
                You can see this Opportunity because its account is shared in All Accounts, but only the
                people who work that account can change it.
              </p>
            ) : null}
            <div className="mt-4">
              <FactStrip
                facts={factsOf(deal, canManage && isOpen ? () => setDayBox("closing") : undefined)}
                footer={
                  <>
                    {dayBox === "closing" ? <div className="border-t border-line px-4 py-3 sm:px-5"><DayBox deal={deal} kind="closing" onClose={() => setDayBox(null)} /></div> : null}
                    <NextStepFact deal={deal} canManage={canManage} />
                    {takeOuts.map((t) => (
                      <FactRow
                        key={t.id}
                        label="Take-out"
                        actions={<Button type="button" variant="outline" onClick={() => setWanted({ tab: "tasks" })} className="h-8 px-3 text-caption font-bold">See in Tasks</Button>}
                      >
                        {t.title}{" "}
                        <span className={`text-caption ${t.overdue ? "font-semibold text-danger" : "text-ink-muted"}`}>
                          {[dueWords(t.dueOn, todayIso()), t.assignedToName, t.givenByName ? `from ${t.givenByName}` : null].filter(Boolean).join(" · ")}
                        </span>
                      </FactRow>
                    ))}
                    <NeedFact deal={deal} canManage={canManage} />
                    {isOpen && deal.quotes.length === 0 ? (
                      <FactRow
                        label="Quote planned"
                        actions={canManage && dayBox !== "quote" ? <Button type="button" variant="outline" onClick={() => setDayBox("quote")} className="h-8 px-3 text-caption font-bold">{deal.expectedQuoteOn ? "Change day" : "Add a day"}</Button> : null}
                        box={dayBox === "quote" ? <DayBox deal={deal} kind="quote" onClose={() => setDayBox(null)} /> : null}
                      >
                        {deal.expectedQuoteOn ? <>{dayText(deal.expectedQuoteOn)} <span className={`text-caption ${deal.expectedQuoteOn < todayIso() ? "font-semibold text-danger" : "text-ink-muted"}`}>{dueWords(deal.expectedQuoteOn, todayIso())}</span></> : <span className="text-ink-muted">No day yet</span>}
                      </FactRow>
                    ) : null}
                  </>
                }
              />
            </div>
          </header>

          {canManage ? (
            <OpportunityFormDialog
              accountId={deal.salesAccountId}
              deal={deal}
              open={editOpen}
              onOpenChange={setEditOpen}
            />
          ) : null}

          <HandOverDialog deal={deal} open={handOverOpen} onOpenChange={setHandOverOpen} />

          <RecordTabs<DealTab>
            initialTab={initialTab}
            wanted={wanted}
            main={["workflow", "status", "products"]}
            tabs={[
              { value: "workflow", icon: RiRouteLine, label: "Workflow", content: (
                <div className="grid gap-4">
                  <WorkflowPanel deal={deal} canManage={canManage} canChangeStage={can("opportunity.change_stage")} canSkipQuote={can("opportunity.skip_quote")} />
                  <OpportunityAboutPanel deal={deal} onEdit={canManage ? () => setEditOpen(true) : undefined} />
                </div>
              ) },
              { value: "status", icon: RiFlagLine, label: "Status", content: (
                <StatusPanel
                  deal={deal}
                  canManage={canManage && can("opportunity.change_status")}
                  isSalesAdmin={isSalesAdmin}
                  isSalesLead={salesRoleFlags(user).isLead}
                  people={overviewQuery.data?.people}
                  onOpenProducts={() => setWanted({ tab: "products" })}
                />
              ) },
              // The prices we sent sit beside what they are for (owner, 2026-12-31).
              { value: "products", icon: RiBox3Line, label: deal.track === "SOFTWARE_DEVELOPMENT" ? "Modules" : "Products", count: deal.lines.length, content: (
                <div className="grid gap-4">
                  <LinesPanel deal={deal} canManage={canManage && can("opportunity.edit_products")} />
                  <QuotesPanel deal={deal} canManage={canManage} />
                </div>
              ) },
              // "Payments", once "Money" (owner, 2026-10-18). Sales Admins and
              // Super Admins also get the payments table above the money section.
              ...(deal.status === "WON"
                ? [{
                    value: "money" as const,
                    icon: RiMoneyDollarCircleLine,
                    label: "Payments",
                    content: (
                      <div className="grid gap-4">
                        {isSalesAdmin ? <PaymentsTable filter={{ opportunityId: deal.id }} /> : null}
                        <MoneySection opportunityId={deal.id} />
                      </div>
                    ),
                  }]
                : []),
              { value: "project", icon: RiFolder3Line, label: "Project", content: <OpportunityProjectPanel deal={deal} canStart={canStart} /> },
              { value: "documents", icon: RiFileTextLine, label: "Documents", count: counts?.documents, content: <DocumentsPanel opportunityId={deal.id} canManage={canManage} canRemoveLinks={can("opportunity.remove_document")} /> },
              { value: "meetings", icon: RiCalendar2Line, label: "Meetings", count: counts?.meetings, content: <MeetingsPanel accountId={deal.salesAccountId} opportunityId={deal.id} canManage={canManage} /> },
              { value: "tasks", icon: RiTaskLine, label: "Tasks", count: counts?.tasks, alert: counts?.lateTasks ? `${counts.lateTasks} late` : null, content: <TasksPanel accountId={deal.salesAccountId} opportunityId={deal.id} canManage={canManage} /> },
              {
                value: "comments",
                icon: RiChat3Line,
                label: "Comments",
                count: counts?.comments,
                content: (
                  <CommentPanel
                    entity="OPPORTUNITY"
                    entityId={deal.id}
                    // "Comments" here, "Remarks" on an account. Same component,
                    // and the two labels must not be made consistent.
                    label="Comments"
                    kinds={
                      isSalesAdmin
                        ? ["GENERAL", "CUSTOMER_FEEDBACK", "MANAGEMENT_NOTE"]
                        : ["GENERAL", "CUSTOMER_FEEDBACK"]
                    }
                    canWrite={canManage}
                  />
                ),
              },
              {
                value: "timeline",
                icon: RiHistoryLine,
                label: "Timeline History",
                content: (
                  <div className="grid items-start gap-4 lg:grid-cols-2">
                    <OpportunityTimelinePanel opportunityId={deal.id} />
                    <OpportunityHistoryPanel opportunityId={deal.id} />
                  </div>
                ),
              },
            ]}
          />
        </>
      ) : null}
    </>
  )
}