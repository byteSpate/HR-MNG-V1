"use client"

import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { RiArrowDownSLine, RiPencilLine } from "@remixicon/react"

import { getAccountProfile } from "@/lib/api/sales/accounts"
import { salesKeys } from "@/lib/api/sales/keys"
import { answerLine } from "@/lib/account-profile"
import { useSession } from "@/lib/auth/session-context"
import { TONE } from "@/components/dashboard/record-kit"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"
import { ProfileEditDialog } from "@/components/sales/accounts/profile-edit-dialog"
import { Button } from "@/components/ui/button"

const onDay = (iso: string) => new Date(iso).toLocaleDateString()

function Row({ question, line, note }: { question: string; line: string | null; note: string | null }) {
  return (
    <div className="grid gap-x-6 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <dt className={`text-caption ${TONE.muted}`}>{question}</dt>
      <dd className="text-body-sm font-semibold [overflow-wrap:anywhere]">
        {line ?? <span className={`font-normal ${TONE.muted}`}>Not recorded</span>}
        {note ? <span className={`block text-caption font-normal ${TONE.muted}`}>{note}</span> : null}
      </dd>
    </div>
  )
}

/** One group of questions that opens and closes. Native `details`, so the keyboard and search work. */
function Group({ title, count, open, warn, children }: { title: string; count: number; open?: boolean; warn?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-t border-line">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-body-sm font-bold hover:text-action-ink focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span className={warn ? "text-warning" : undefined}>{title}</span>
        <span className="text-caption font-normal text-ink-muted tabular-nums">{count}</span>
        <RiArrowDownSLine className="ml-auto size-4 text-ink-muted transition-transform duration-200 ease-out-quint group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <dl className="animate-in divide-y divide-surface-sunken pb-3 duration-150 fade-in-0">{children}</dl>
    </details>
  )
}

/**
 * The Company profile on an account's About tab: what the team knows about the
 * company. The questions nobody has answered come first and open; the answered
 * ones are folded by group, so the tab is not one long list (owner,
 * 2026-12-31). Only the people who can edit the account see the Edit button.
 */
export function CompanyProfilePanel({ accountId }: { accountId: string }) {
  const { accessToken } = useSession()
  const [editing, setEditing] = useState(false)
  const query = useQuery({
    queryKey: salesKeys.accountProfile(accountId),
    queryFn: () => getAccountProfile(accessToken!, accountId),
    enabled: !!accessToken,
  })

  if (query.isPending) return <PanelSkeleton />
  if (query.isError) return <PanelError onRetry={() => query.refetch()} />
  const profile = query.data
  const todo = profile.groups.flatMap((group) => group.questions.filter((q) => answerLine(q) === null))
  const answered = profile.groups
    .map((group) => ({ ...group, questions: group.questions.filter((q) => answerLine(q) !== null) }))
    .filter((group) => group.questions.length > 0)

  return (
    <Panel>
      <PanelHeading
        title="Company profile"
        action={
          profile.canManage ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(true)}
              className="h-8 gap-1.5 px-3 text-caption font-bold"
            >
              <RiPencilLine className="size-3.5" aria-hidden />
              Edit profile
            </Button>
          ) : null
        }
      />
      <p className={`-mt-1 mb-3 text-caption ${TONE.muted}`}>
        {profile.answered} of {profile.total} questions answered. The IT setup questions are on the Heatmap tab.
      </p>

      {todo.length > 0 ? (
        <Group title="Still to answer" count={todo.length} open warn>
          {todo.map((q) => <Row key={q.key} question={q.text} line={null} note={null} />)}
        </Group>
      ) : null}
      {answered.map((group) => (
        // With every question answered, the first group is open, so the box is never just titles.
        <Group key={group.key} title={group.title} count={group.questions.length} open={todo.length === 0 && group.key === answered[0].key}>
          {group.questions.map((q) => (
            <Row key={q.key} question={q.text} line={answerLine(q)} note={q.answeredAt ? `${q.answeredByName ?? "Someone"} · ${onDay(q.answeredAt)}` : null} />
          ))}
        </Group>
      ))}
      {profile.custom.length > 0 ? (
        <Group title="Other questions" count={profile.custom.length}>
          {profile.custom.map((c) => (
            <Row key={c.id} question={c.question} line={c.answer} note={`${c.answeredByName ?? "Someone"} · ${onDay(c.answeredAt)}`} />
          ))}
        </Group>
      ) : null}

      {profile.canManage ? (
        <ProfileEditDialog accountId={accountId} profile={profile} open={editing} onOpenChange={setEditing} />
      ) : null}
    </Panel>
  )
}
