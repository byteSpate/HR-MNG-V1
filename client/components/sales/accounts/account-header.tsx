"use client"

import { useState, type ReactNode } from "react"
import { RiAddLine, RiAlertLine, RiBuilding2Line, RiEyeLine, RiGlobalLine, RiGroupLine, RiMapPinLine, RiPhoneLine, RiUserStarLine, type RemixiconComponentType } from "@remixicon/react"

import type { SalesAccountSummary } from "@/lib/api/types"
import { initialsFrom } from "@/lib/auth/use-identity"
import { mapsHref, websiteHref } from "@/lib/website"
import { Tag } from "@/components/dashboard/tag"
import { UserAvatar } from "@/components/dashboard/user-avatar"
import { Heading } from "@/components/ds/heading"
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE } from "@/components/sales/shared/sales-shared"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

const QUIET = "h-9 px-3 text-caption font-bold"

function Fact({ icon: Icon, label, children }: { icon: RemixiconComponentType; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface-subtle px-4 py-3 sm:px-5">
      <dt className="flex items-center gap-1.5 text-caption font-semibold text-ink-muted">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {label}
      </dt>
      <dd className="mt-1.5 text-body-sm font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

const TOUCH = "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2 text-caption font-bold whitespace-nowrap text-ink focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"

const missing = <span className="font-normal text-ink-muted">Not recorded</span>

export interface AccountActions {
  onNewOpportunity?: () => void
  onLogMeeting?: () => void
  onAddContact?: () => void
  onEdit?: () => void
  onChooseOwner?: () => void
}

/**
 * Who this company is, on every tab (owner, 2026-12-31): the name and its
 * status, what a person does most from here, and the five facts that used to
 * be small grey text.
 */
export function AccountHeader({ account, actions, phone }: {
  account: SalesAccountSummary
  actions: AccountActions
  /** The main contact's number, for the Call button on a phone. */
  phone?: string | null
}) {
  const [showFacts, setShowFacts] = useState(false)
  const website = account.website ? websiteHref(account.website) : null
  const added = new Date(account.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  return (
    <header className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5 sm:py-5">
        <span aria-hidden className="hidden size-12 shrink-0 place-items-center rounded-md bg-action font-heading text-title-sm font-bold text-on-dark md:grid">
          {initialsFrom(account.name)}
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <Heading level="page" className="[overflow-wrap:anywhere]">{account.name}</Heading>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
            <Tag label={ACCOUNT_STATUS_LABEL[account.status]} tone={ACCOUNT_STATUS_TONE[account.status]} />
            {account.canManage ? null : <Tag label="View only" tone="neutral" />}
            {/* The reason lives beside the status it explains. */}
            {account.statusReason ? <span className="[overflow-wrap:anywhere]">{account.statusReason}</span> : null}
            <span>Added {added}</span>
          </div>
        </div>
        {actions.onNewOpportunity || actions.onLogMeeting || actions.onAddContact || actions.onEdit ? (
          // On a phone a meeting and a contact are added from their own tabs.
          <div className="flex flex-wrap gap-2">
            {actions.onNewOpportunity ? (
              <Button type="button" onClick={actions.onNewOpportunity} className="h-9 gap-1.5 bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover">
                <RiAddLine className="size-4" aria-hidden />
                New opportunity
              </Button>
            ) : null}
            {actions.onLogMeeting ? <Button type="button" variant="outline" onClick={actions.onLogMeeting} className={cn(QUIET, "max-md:hidden")}>Schedule meeting</Button> : null}
            {actions.onAddContact ? <Button type="button" variant="outline" onClick={actions.onAddContact} className={cn(QUIET, "max-md:hidden")}>Add contact</Button> : null}
            {actions.onEdit ? <Button type="button" variant="outline" onClick={actions.onEdit} className={QUIET}>Edit</Button> : null}
          </div>
        ) : null}
      </div>

      {/* On a phone: what a seller needs on the road, then the facts on request. */}
      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 md:hidden">
        {phone ? <a href={`tel:${phone}`} className={TOUCH}><RiPhoneLine className="size-4" aria-hidden />Call</a> : null}
        {account.address ? <a href={mapsHref(account.address)} target="_blank" rel="noopener noreferrer" className={TOUCH}><RiMapPinLine className="size-4" aria-hidden />Map</a> : null}
        {website ? <a href={website} target="_blank" rel="noopener noreferrer" className={TOUCH}><RiGlobalLine className="size-4" aria-hidden />Website</a> : null}
        <button type="button" aria-expanded={showFacts} onClick={() => setShowFacts(!showFacts)} className={TOUCH}>{showFacts ? "Hide details" : "Details"}</button>
      </div>

      <dl className={cn("gap-px border-t border-line bg-line sm:grid-cols-2 md:grid lg:grid-cols-[1fr_1.4fr_0.9fr_1.1fr_1.6fr]", showFacts ? "grid" : "hidden")}>
        <Fact icon={RiUserStarLine} label="Owner">
          <span className="flex items-center gap-2">
            <UserAvatar name={account.ownerName} avatarUrl={account.ownerAvatarUrl} className="size-7" textClassName="text-caption" />
            {account.ownerName}
          </span>
        </Fact>
        <Fact icon={RiGroupLine} label="Collaborators">
          {account.assignees.length === 0 ? <span className="font-normal text-ink-muted">None</span> : (
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
              {account.assignees.map((person) => (
                <li key={person.id} className="flex items-center gap-2">
                  <UserAvatar name={person.fullName} avatarUrl={person.avatarUrl} className="size-7" textClassName="text-caption" />
                  {person.fullName}
                </li>
              ))}
            </ul>
          )}
        </Fact>
        <Fact icon={RiBuilding2Line} label="Industry">{account.industry || missing}</Fact>
        <Fact icon={RiGlobalLine} label="Website">
          {!account.website ? missing : website ? (
            <a href={website} target="_blank" rel="noopener noreferrer" className="text-action-ink underline underline-offset-2 hover:no-underline">{account.website}</a>
          ) : account.website}
        </Fact>
        <Fact icon={RiMapPinLine} label="Address">
          {!account.address ? missing : (
            <>
              {account.address}{" "}
              <a href={mapsHref(account.address)} target="_blank" rel="noopener noreferrer" className="text-caption whitespace-nowrap text-action-ink underline underline-offset-2 hover:no-underline">Open in Maps</a>
            </>
          )}
        </Fact>
      </dl>

      {/* Louder than the view-only note, and shown to everyone: an account whose
          owner cannot work it is a gap in coverage. */}
      {account.ownerActive ? null : (
        <p className="flex items-start gap-1.5 border-t border-warning-line bg-warning-tint px-4 py-2 text-caption leading-relaxed text-warning sm:px-5">
          <RiAlertLine className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            {account.ownerName} can no longer work this account. Their Techno Sales Hub access has been removed or they have left. It needs a new owner.
            {actions.onChooseOwner ? (
              <Button type="button" variant="link" onClick={actions.onChooseOwner} className="ml-1.5 h-auto p-0 text-caption font-bold text-warning underline">
                Choose a new owner
              </Button>
            ) : null}
          </span>
        </p>
      )}
      {account.canManage ? null : (
        <p className="flex items-start gap-1.5 border-t border-line px-4 py-2 text-caption leading-relaxed text-ink-muted sm:px-5">
          <RiEyeLine className="mt-px size-3.5 shrink-0" aria-hidden />
          You can see this account because it is shared in All Accounts. Only its owner, its collaborators, a Sales Manager or a Sales Admin can add contacts or log activity on it.
        </p>
      )}
    </header>
  )
}
