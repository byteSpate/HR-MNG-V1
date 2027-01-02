"use client"

import { useState } from "react"
import { BackLink } from "@/components/sales/shared/back-link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  RiCalendar2Line,
  RiContactsLine,
  RiErrorWarningLine,
  RiFlashlightLine,
  RiFolder3Line,
  RiGridLine,
  RiHistoryLine,
  RiInformationLine,
  RiMessage2Line,
  RiMoneyDollarCircleLine,
  RiTaskLine,
} from "@remixicon/react"

import { getAccountOverview, getSalesAccount, listContacts } from "@/lib/api/sales/accounts"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesAccountSummary } from "@/lib/api/types"
import { ApiError } from "@/lib/api/client"
import { useSession } from "@/lib/auth/session-context"
import { MeetingsPanel, TasksPanel } from "@/components/sales/shared/plan-panels"
import { AccountHeatmapPanel } from "@/components/sales/accounts/account-heatmap-panel"
import { PaymentsTable } from "@/components/sales/payments/payments-table"
import { AccountEditDialog } from "@/components/sales/accounts/account-edit-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { RecordTabs } from "@/components/sales/shared/record-tabs"
import { CommentPanel } from "@/components/sales/shared/comment-panel"
import { AccountHeader } from "@/components/sales/accounts/account-header"
import { MeetingFormDialog } from "@/components/sales/meetings/meeting-dialogs"
import { OpportunityFormDialog } from "@/components/sales/opportunities/opportunity-form-dialog"
import { AccountContactDialog, ContactsPanel } from "@/components/sales/accounts/contacts-panel"
import { AccountAboutPanel } from "@/components/sales/accounts/account-about-panel"
import { VisitingCardPanel } from "@/components/sales/accounts/visiting-card-panel"
import { AccountOpportunitiesPanel } from "@/components/sales/accounts/account-opportunities-panel"
import { AccountProjectsPanel } from "@/components/sales/accounts/account-projects-panel"
import { AccountHistoryPanel } from "@/components/sales/accounts/account-history-panel"
import { AccountTimelinePanel } from "@/components/sales/accounts/account-timeline-panel"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { salesRoleFlags } from "@/lib/sales-role"

type AccountTab = "about" | "contacts" | "opportunities" | "projects" | "payments" | "heatmap" | "timeline" | "meetings" | "tasks" | "remarks"

/**
 * The account page: a header card, then one tab per area (spec 2026-09-28
 * §1.1). The open tab lives in `?tab=`, so a link to this account opens the
 * tab the sender meant and a link with no `?tab` opens the first one.
 */
export function AccountDetail({ accountId, initialTab }: { accountId: string; initialTab: string | null }) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken

  const queryClient = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [openForm, setOpenForm] = useState<"opportunity" | "meeting" | "contact" | null>(null)
  const [wanted, setWanted] = useState<{ tab: AccountTab } | null>(null)
  // Opening from the flag rather than the Edit button changes the dialog's
  // title and leads with the owner, because the reason is already known.
  const [editFocusOwner, setEditFocusOwner] = useState(false)

  // Management notes are admin-only to write. The server refuses either way;
  // hiding the option keeps a control that cannot act off the screen.
  const isSalesAdmin = salesRoleFlags(user).isAdmin
  // A Sales Admin can switch editing off for Sales Users. For looks only: the
  // server refuses the edit either way.
  const { can } = useSalesPermissions()

  const accountQuery = useQuery({
    queryKey: ["sales", "accounts", accountId],
    queryFn: () => getSalesAccount(accessToken!, accountId),
    enabled: isAuthed,
    // The list the reader came from already holds this account, so the page
    // draws at once and the fresh copy replaces it.
    placeholderData: () =>
      queryClient
        .getQueriesData<SalesAccountSummary[]>({ queryKey: ["sales", "accounts"] })
        .flatMap(([, list]) => (Array.isArray(list) ? list : []))
        .find((a) => a.id === accountId && "ownerEmployeeId" in a),
  })

  const overviewQuery = useQuery({
    queryKey: salesKeys.accountOverview(accountId),
    queryFn: () => getAccountOverview(accessToken!, accountId),
    enabled: isAuthed,
  })
  const counts = overviewQuery.data?.counts

  function openEdit(focusOwner: boolean) {
    setEditFocusOwner(focusOwner)
    setEditOpen(true)
  }

  // The Contacts tab reads the same list, so this is not a second request there.
  const contactsQuery = useQuery({
    queryKey: salesKeys.accountContacts(accountId),
    queryFn: () => listContacts(accessToken!, accountId),
    enabled: !!accessToken,
  })
  const callable = (contactsQuery.data ?? []).filter((c) => c.phone && c.status !== "INVALID")
  const mainPhone = (callable.find((c) => c.isPrimary) ?? callable[0])?.phone ?? null

  return (
    <>
      <div className="pt-6 pb-4">
        {/* With no page behind, All Accounts, not My Accounts: the latter can
            not list an account this viewer only has read access to. */}
        <BackLink href="/sales/accounts" label="All Accounts" />
      </div>

      {sessionStatus === "loading" || accountQuery.isPending ? (
        <div className="rounded-md border border-line bg-surface px-5 py-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-2 h-3.5 w-64" />
        </div>
      ) : accountQuery.isError ? (
        <div className="rounded-md border border-line bg-surface px-5 py-8 text-center">
          <span className="mx-auto mb-2 flex size-9 items-center justify-center rounded-md bg-danger-tint text-danger">
            <RiErrorWarningLine className="size-5" aria-hidden />
          </span>
          {/* Server refusal, verbatim — "That Sales Account does not exist,
              or is not yours" already says the right thing. */}
          <p className="text-body-sm font-semibold text-danger">
            {accountQuery.error instanceof ApiError
              ? accountQuery.error.message
              : "This account could not be loaded."}
          </p>
        </div>
      ) : (
        <AccountHeader
          account={accountQuery.data}
          phone={mainPhone}
          actions={
            accountQuery.data.canManage
              ? {
                  onNewOpportunity: can("opportunity.create") ? () => setOpenForm("opportunity") : undefined,
                  onLogMeeting: can("meeting.create") ? () => setOpenForm("meeting") : undefined,
                  onAddContact: () => setOpenForm("contact"),
                  onEdit: can("account.edit") ? () => openEdit(false) : undefined,
                  onChooseOwner: accountQuery.data.canChangeOwner && can("account.edit") ? () => openEdit(true) : undefined,
                }
              : {}
          }
        />
      )}

      {accountQuery.data ? (
        <RecordTabs<AccountTab>
          initialTab={initialTab}
          wanted={wanted}
          main={["about", "contacts", "opportunities"]}
          tabs={[
            { value: "about", icon: RiInformationLine, label: "About", content: <AccountAboutPanel account={accountQuery.data} overview={overviewQuery} onOpenContacts={() => setWanted({ tab: "contacts" })} /> },
            {
              value: "contacts",
              icon: RiContactsLine,
              label: "Contacts",
              count: counts?.contacts,
              // The visiting card is the contact details of the person the team
              // met, so it sits with the contacts. It belongs to the account, not
              // to one contact person: there is no link between the two.
              content: (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
                  <ContactsPanel accountId={accountId} canManage={accountQuery.data.canManage} />
                  <VisitingCardPanel account={accountQuery.data} />
                </div>
              ),
            },
            { value: "opportunities", icon: RiFlashlightLine, label: "Opportunities", count: counts?.opportunities, content: <AccountOpportunitiesPanel account={accountQuery.data} /> },
            { value: "projects", icon: RiFolder3Line, label: "Post Activities", content: <AccountProjectsPanel accountId={accountId} /> },
            // Sales Admins and Super Admins only (owner, 2026-10-18).
            ...(isSalesAdmin
              ? [{ value: "payments" as const, icon: RiMoneyDollarCircleLine, label: "Payments", content: <PaymentsTable filter={{ accountId }} showOpportunity /> }]
              : []),
            { value: "heatmap", icon: RiGridLine, label: "Heatmap", content: <AccountHeatmapPanel accountId={accountId} /> },
            {
              value: "timeline",
              icon: RiHistoryLine,
              label: "Timeline History",
              content: (
                <div className="grid gap-4">
                  <AccountTimelinePanel
                    accountId={accountId}
                    canManage={accountQuery.data.canManage}
                    canLog={accountQuery.data.canLogActivity}
                  />
                  <AccountHistoryPanel accountId={accountId} />
                </div>
              ),
            },
            { value: "meetings", icon: RiCalendar2Line, label: "Meetings", count: counts?.meetings, content: <MeetingsPanel accountId={accountId} canManage={accountQuery.data.canManage} /> },
            { value: "tasks", icon: RiTaskLine, label: "Tasks", count: counts?.tasks, alert: counts?.lateTasks ? `${counts.lateTasks} late` : null, content: <TasksPanel accountId={accountId} canManage={accountQuery.data.canManage} /> },
            // Last, by the owner's wish (2026-10-18).
            {
              value: "remarks",
              icon: RiMessage2Line,
              label: "Remarks",
              count: counts?.remarks,
              // "Remarks" here and "Comments" on an Opportunity, from one
              // component. That is the business's own vocabulary and the two
              // labels must not be made consistent with each other.
              content: (
                <CommentPanel
                  entity="SALES_ACCOUNT"
                  entityId={accountQuery.data.id}
                  label="Remarks"
                  // Customer feedback is offered on an Opportunity only: it is
                  // always about a specific Opportunity.
                  kinds={isSalesAdmin ? ["GENERAL", "MANAGEMENT_NOTE"] : ["GENERAL"]}
                  canWrite={accountQuery.data.canManage}
                />
              ),
            },
          ]}
        />
      ) : null}

      {accountQuery.data && accountQuery.data.canManage ? (
        <>
        <AccountEditDialog
          account={accountQuery.data}
          open={editOpen}
          onOpenChange={setEditOpen}
          focusOwner={editFocusOwner}
        />
        <OpportunityFormDialog accountId={accountId} open={openForm === "opportunity"} onOpenChange={(open) => setOpenForm(open ? "opportunity" : null)} />
        <MeetingFormDialog accountId={accountId} open={openForm === "meeting"} onOpenChange={(open) => setOpenForm(open ? "meeting" : null)} />
        <AccountContactDialog accountId={accountId} open={openForm === "contact"} onOpenChange={(open) => setOpenForm(open ? "contact" : null)} />
        </>
      ) : null}
    </>
  )
}