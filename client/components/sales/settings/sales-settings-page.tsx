"use client"

/**
 * `/sales/settings`: Sales Settings (revision §25.30), for everyone in the hub.
 *
 * The minutes template is its first section, open to Sales Users as well as
 * Sales Admins since 2026-09-15: the format changes often, and waiting for an
 * admin slowed people down. The server records who made each change. The
 * Permission switches join it as "Who can do what", and the Heatmap list
 * (owner, 2026-10-13) after that. Each section says who may change it.
 */

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpLine,
  RiDeleteBinLine,
  RiErrorWarningLine,
  RiRefreshLine,
} from "@remixicon/react"

import { getMinutesTemplate, saveMinutesTemplate } from "@/lib/api/sales/minutes"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { MinutesKind, MinutesTemplate, MinutesTemplateSection } from "@/lib/api/types"
import { PageHeader } from "@/components/dashboard/page-header"
import { CheckboxField, FormError, PanelAlert, PanelNotice, TONE, toMessage } from "@/components/dashboard/record-kit"
import { MINUTES_KIND_LABEL, shortDay } from "@/components/sales/shared/sales-shared"
import { SWITCHED_OFF_HINT } from "@/components/sales/shared/permission-state"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { HeatmapListPanel } from "./heatmap-list-panel"
import { PermissionsPanel } from "./permissions-panel"
import { RemovalRequestsPanel } from "./removal-requests-panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Heading } from "@/components/ds/heading"

const KINDS = Object.keys(MINUTES_KIND_LABEL) as MinutesKind[]

const PRIMARY = "h-auto rounded-md bg-action px-3.5 py-2 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET =
  "h-auto rounded-md px-3.5 py-2 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

export function SalesSettingsPage() {
  const { status } = useSession()

  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Sales Settings"
        sub="How the Sales Hub works for everyone. Each part below says who can change it. Every change is recorded with who made it."
      />
      {status === "loading" ? (
        <PanelLoading />
      ) : (
        <div className="grid gap-4">
          {/* First, because it is the one thing here that waits for a Sales
              Admin. It renders nothing for a Sales User. */}
          <RemovalRequestsPanel />
          <MinutesTemplatePanel />
          <PermissionsPanel />
          {/* Sales Admins only. It renders nothing for a Sales User. */}
          <HeatmapListPanel />
        </div>
      )}
    </>
  )
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5.5 sm:py-5">{children}</section>
}

function PanelLoading() {
  return (
    <Panel>
      <Skeleton className="h-4 w-40" />
      <div className="mt-4 space-y-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-2/3" />
      </div>
    </Panel>
  )
}

function MinutesTemplatePanel() {
  const { accessToken, status } = useSession()
  const { can } = useSalesPermissions()
  // A Sales Admin can switch this off for Sales Users. The server refuses a
  // save either way, so this only saves a wasted click.
  const mayEdit = can("minutes.edit_template")
  const [saved, setSaved] = useState(false)
  const query = useQuery({
    queryKey: salesKeys.minutesTemplate(),
    queryFn: () => getMinutesTemplate(accessToken!),
    enabled: status === "authenticated" && !!accessToken,
  })

  if (query.isPending) return <PanelLoading />
  // Only when there is nothing to show: a refresh that fails later keeps the form (below).
  if (!query.data) {
    return (
      <Panel>
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="flex size-9 items-center justify-center rounded-md bg-danger-tint text-danger">
            <RiErrorWarningLine className="size-5" aria-hidden />
          </span>
          <div className="text-body-sm font-bold">The minutes template could not be loaded</div>
          <p className={`text-caption ${TONE.muted}`}>{toMessage(query.error)}</p>
          <Button onClick={() => query.refetch()} className={PRIMARY}>
            <RiRefreshLine className="size-4" aria-hidden />
            Retry
          </Button>
        </div>
      </Panel>
    )
  }

  return (
    <div className="grid gap-3">
      <p className={`text-caption ${TONE.muted}`}>
        Who can change this: every Sales User, unless a Sales Admin turns it off in &quot;Who can do what&quot; below.
      </p>
      {!mayEdit ? <PanelAlert>{SWITCHED_OFF_HINT} Ask a Sales Admin to turn it on.</PanelAlert> : null}
      {saved ? (
        <PanelNotice onDismiss={() => setSaved(false)}>
          Saved. Minutes started from now on use this template. Minutes already started keep their sections.
        </PanelNotice>
      ) : null}
      {query.isError ? (
        <PanelAlert>
          The latest template could not be loaded, so this page may be out of date. Your changes are still here.{" "}
          {toMessage(query.error)}
        </PanelAlert>
      ) : null}
      <fieldset disabled={!mayEdit} className="m-0 min-w-0 border-0 p-0">
        <TemplateEditor
          template={query.data}
          onSaved={() => setSaved(true)}
          onEdit={() => setSaved(false)}
        />
      </fieldset>
    </div>
  )
}

/** Only what the template holds, in a form two lists can be compared on. */
function normalise(sections: MinutesTemplateSection[]) {
  return JSON.stringify(
    sections.map(({ heading, kind, startsWithOutcome }) => ({ heading: heading.trim(), kind, outcome: !!startsWithOutcome }))
  )
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

function TemplateEditor({
  template,
  onSaved,
  onEdit,
}: {
  template: MinutesTemplate
  onSaved: () => void
  onEdit: () => void
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [sections, setSections] = useState<MinutesTemplateSection[]>(() => template.sections.map((s) => ({ ...s })))
  const [error, setError] = useState<string | null>(null)
  const serverCopy = normalise(template.sections)
  const dirty = normalise(sections) !== serverCopy

  /**
   * The template is shared, so the server's copy can change under an open
   * form: after a save here, or when somebody else saves. The form used to
   * start again on every change, which wiped whatever was being typed. Now a
   * newer copy is taken in only when this form has nothing of its own, or
   * already matches it; otherwise the changes stay and a notice says so.
   * Worked out during render from the copy seen last, so no stale frame shows.
   */
  const [seen, setSeen] = useState(serverCopy)
  const [movedUnder, setMovedUnder] = useState(false)
  if (serverCopy !== seen) {
    const mine = normalise(sections)
    setSeen(serverCopy)
    if (mine === seen || mine === serverCopy) {
      setSections(template.sections.map((s) => ({ ...s })))
      setMovedUnder(false)
    } else {
      setMovedUnder(true)
    }
  }

  const save = useMutation({
    mutationFn: () =>
      saveMinutesTemplate(
        accessToken!,
        sections.map((s) => ({
          heading: s.heading.trim(),
          kind: s.kind,
          ...(s.startsWithOutcome && (s.kind === "PARAGRAPHS" || s.kind === "RICH") ? { startsWithOutcome: true } : {}),
        }))
      ),
    onSuccess: (next) => {
      queryClient.setQueryData(salesKeys.minutesTemplate(), next)
      onSaved()
    },
    // Verbatim: the server names the rule the template breaks.
    onError: (err) => setError(toMessage(err)),
  })

  function change(next: MinutesTemplateSection[]) {
    setSections(next)
    setError(null)
    onEdit()
  }

  function update(index: number, patch: Partial<MinutesTemplateSection>) {
    change(sections.map((section, i) => (i === index ? { ...section, ...patch } : section)))
  }

  /** One section starts with the outcome note at most, so ticking one clears the rest. */
  function markOutcome(index: number, on: boolean) {
    change(sections.map((section, i) => ({ ...section, startsWithOutcome: i === index ? on : false })))
  }

  function submit() {
    setError(null)
    if (sections.some((section) => !section.heading.trim())) {
      setError("Give every section a heading.")
      return
    }
    save.mutate()
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Heading level="section">Minutes template</Heading>
          <p className={`mt-0.5 max-w-[68ch] text-caption leading-relaxed ${TONE.muted}`}>
            New minutes start with these sections, in this order. Minutes already started keep the sections they
            have. A single document can still add its own sections.
          </p>
        </div>
        <span className={`text-caption ${TONE.muted}`}>
          {template.isDefault
            ? "The default, from the team's own documents"
            : template.updatedAt
              ? `Last changed ${shortDay(template.updatedAt)}`
              : null}
        </span>
      </div>

      {/* Locked while a save is out, so what is typed meanwhile is not taken for somebody else's change. */}
      <ol
        inert={save.isPending}
        aria-busy={save.isPending}
        className={`mt-4 grid gap-2 transition-opacity motion-reduce:transition-none ${save.isPending ? "opacity-60" : ""}`}
      >
        {sections.map((section, index) => (
          <li key={index} className="rounded-md border border-surface-sunken px-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-5 text-body-sm font-bold text-ink-muted tabular-nums">{index + 1}.</span>
              <Input
                aria-label={`Heading of section ${index + 1}`}
                value={section.heading}
                onChange={(e) => update(index, { heading: e.target.value })}
                className="h-9 min-w-[12rem] flex-1 font-semibold"
              />
              <Select
                value={section.kind}
                onValueChange={(v) =>
                  v &&
                  update(index, {
                    kind: v as MinutesKind,
                    // Only paragraphs or formatted text can hold the outcome note.
                    ...(v === "PARAGRAPHS" || v === "RICH" ? {} : { startsWithOutcome: false }),
                  })
                }
              >
                <SelectTrigger aria-label={`What section ${index + 1} holds`} className="h-9 w-52">
                  <SelectValue>{(v: string | null) => MINUTES_KIND_LABEL[(v ?? section.kind) as MinutesKind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {MINUTES_KIND_LABEL[kind]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center">
                <IconButton label="Move up" disabled={index === 0} onClick={() => change(move(sections, index, -1))}>
                  <RiArrowUpLine className="size-4" aria-hidden />
                </IconButton>
                <IconButton
                  label="Move down"
                  disabled={index === sections.length - 1}
                  onClick={() => change(move(sections, index, 1))}
                >
                  <RiArrowDownLine className="size-4" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Remove ${section.heading || `section ${index + 1}`}`}
                  disabled={sections.length === 1}
                  onClick={() => change(sections.filter((_, i) => i !== index))}
                >
                  <RiDeleteBinLine className="size-4" aria-hidden />
                </IconButton>
              </div>
            </div>
            {section.kind === "PARAGRAPHS" || section.kind === "RICH" ? (
              <div className="mt-1 pl-7">
                <CheckboxField
                  label="Starts with the outcome note from Mark completed"
                  checked={!!section.startsWithOutcome}
                  onChange={(on) => markOutcome(index, on)}
                />
              </div>
            ) : section.kind === "TABLE" ? (
              <p className={`mt-1 pl-7 text-caption ${TONE.muted}`}>
                Its columns are fixed: SL, Action Item, Responsible Person/Team and Status. A row can become a task.
              </p>
            ) : null}
          </li>
        ))}
      </ol>

      <Button
        type="button"
        variant="ghost"
        disabled={save.isPending}
        onClick={() => change([...sections, { heading: "", kind: "PARAGRAPHS" }])}
        className="mt-2 h-auto px-2 py-1 text-caption font-bold text-ink-soft hover:bg-surface-hover"
      >
        <RiAddLine className="size-3.5" aria-hidden />
        Add a section
      </Button>

      {movedUnder ? (
        <div className="mt-3">
          <PanelNotice>
            Someone else saved the template while you were changing it. Your changes are still here. Save replaces
            their version; Discard changes shows theirs.
          </PanelNotice>
        </div>
      ) : null}

      {error ? (
        <div className="mt-3">
          <FormError>{error}</FormError>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-surface-sunken pt-4">
        {dirty ? (
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              change(template.sections.map((s) => ({ ...s })))
              setMovedUnder(false)
            }}
            className={QUIET}
          >
            Discard changes
          </Button>
        ) : null}
        <Button type="button" disabled={!dirty || save.isPending} onClick={submit} className={PRIMARY}>
          {save.isPending ? "Saving…" : dirty ? "Save the template" : "No changes"}
        </Button>
      </div>
    </Panel>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="h-8 w-8 shrink-0 p-0 text-ink-muted hover:bg-surface-hover hover:text-ink-body"
    >
      {children}
    </Button>
  )
}
