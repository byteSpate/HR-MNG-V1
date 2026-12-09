"use client"

/**
 * `/sales/meetings/minutes/<id>`: writing a meeting's minutes (revision §25).
 *
 * A full page with a Save button (§25.8). What is typed stays on this page
 * until Save, and leaving with unsaved changes asks first. The header's date,
 * time, place and people are read from the meeting (§25.4), so only Purpose
 * and a line under Meeting With are typed here.
 *
 * The PDFs are made from what is saved, so Preview and Download for sending
 * wait until nothing is unsaved: a preview of something other than what the
 * page shows would be a preview of the wrong document.
 */

import { useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowLeftLine,
  RiArrowUpLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiEyeLine,
} from "@remixicon/react"

import {
  listMeetingAttendeeOptions,
} from "@/lib/api/sales/meetings"
import {
  answerMinutesRequirement,
  deleteMinutes,
  getMinutes,
  getSentMinutesCopy,
  previewMinutes,
  saveMinutes,
  sendMinutes,
} from "@/lib/api/sales/minutes"
import { planWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type {
  MinutesBullet,
  MinutesKind,
  MinutesSectionBody,
  MinutesTableRowBody,
  MinutesTopic,
  SalesMinutesDetail,
} from "@/lib/api/types"
import { PageHeader } from "@/components/dashboard/page-header"
import {
  CheckboxField,
  ConfirmDeleteDialog,
  DialogActions,
  Field,
  FormError,
  PanelAlert,
  TONE,
  toMessage,
} from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { downloadBlob } from "@/components/payroll/payroll-shared"
import { OpportunityFormDialog } from "@/components/sales/opportunities/opportunity-form-dialog"
import { TaskFormDialog } from "@/components/sales/tasks/task-dialogs"
import {
  EMPTY_RICH,
  bulletsToRich,
  paragraphsToRich,
  topicsToRich,
} from "@/components/sales/minutes/rich-text-doc"
import {
  MINUTES_KIND_LABEL,
  MINUTES_STATUS_LABEL,
  MINUTES_STATUS_TONE,
  dateOnlyOf,
  meetingWhen,
  shortDay,
} from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Heading } from "@/components/ds/heading"

// The editor brings Tiptap, about 470 KB. It loads when the box is shown, and
// the placeholder has the same minimum height, so the page does not jump.
const RichTextEditor = dynamic(
  () => import("@/components/sales/minutes/rich-text-editor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-28 animate-pulse rounded-md border border-line bg-surface-subtle" aria-hidden />
    ),
  }
)

/** First-plan decision 21: a follow-up is offered 15 days out. */
const FOLLOW_UP_DAYS = 15
const KINDS = Object.keys(MINUTES_KIND_LABEL) as MinutesKind[]

const PRIMARY = "h-auto rounded-md bg-action px-3.5 py-2 text-caption font-bold text-on-dark hover:bg-action-hover"
const OUTLINE =
  "h-auto rounded-md border border-line bg-surface px-3.5 py-2 text-caption font-bold text-ink hover:bg-surface-subtle"
const QUIET =
  "h-auto rounded-md px-3.5 py-2 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"
const ADD = "h-auto px-2 py-1 text-caption font-bold text-ink-soft hover:bg-surface-hover"

// ── the draft ────────────────────────────────────────────────────────────────

type SectionDraft = MinutesSectionBody & { key: string }
interface PreparerDraft {
  employeeId: string
  name: string
  title: string | null
  titleExtra: string
}
interface Draft {
  purpose: string
  meetingWithNote: string
  sections: SectionDraft[]
  preparers: PreparerDraft[]
}

let sectionSeq = 0
/** A stable key per section, so moving one does not remount the boxes being typed in. */
const newKey = () => `section-${++sectionSeq}`

const inDays = (days: number) => dateOnlyOf(new Date(Date.now() + days * 86_400_000))

function emptyContent(kind: MinutesKind): MinutesSectionBody {
  switch (kind) {
    case "PARAGRAPHS":
      return { heading: "", kind, content: { paragraphs: [] } }
    case "BULLETS":
      return { heading: "", kind, content: { bullets: [] } }
    case "SUBTOPICS":
      return { heading: "", kind, content: { topics: [] } }
    case "RICH":
      return { heading: "", kind, content: structuredClone(EMPTY_RICH) }
    default:
      return { heading: "", kind: "TABLE", content: { rows: [] } }
  }
}

function draftOf(detail: SalesMinutesDetail): Draft {
  return {
    purpose: detail.purpose ?? "",
    meetingWithNote: detail.meetingWithNote ?? "",
    // A copy, so typing never changes the cached document.
    sections: detail.sections.map((section) => ({ ...(structuredClone(section) as MinutesSectionBody), key: newKey() })),
    preparers: detail.preparers.map((p) => ({
      employeeId: p.employeeId,
      name: p.name,
      title: p.title,
      titleExtra: p.titleExtra ?? "",
    })),
  }
}

/** What Save sends, and so what "unsaved" is judged on. The keys are the page's own. */
function bodyOf(draft: Draft) {
  return {
    purpose: draft.purpose.trim() || null,
    meetingWithNote: draft.meetingWithNote.trim() || null,
    sections: draft.sections.map((section) => {
      const { key, ...rest } = section
      void key
      return rest as MinutesSectionBody
    }),
    preparers: draft.preparers.map((p) => ({ employeeId: p.employeeId, titleExtra: p.titleExtra.trim() || null })),
  }
}

function replaceAt<T>(list: T[], index: number, value: T): T[] {
  return list.map((item, i) => (i === index ? value : item))
}

function removeAt<T>(list: T[], index: number): T[] {
  return list.filter((_, i) => i !== index)
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

/** A text section as formatted text, keeping what was typed. Other kinds are returned as they are. */
function toRichSection(section: SectionDraft, number: number): SectionDraft {
  const base = { key: section.key, heading: section.heading, kind: "RICH" as const }
  if (section.kind === "PARAGRAPHS") return { ...base, content: paragraphsToRich(section.content.paragraphs) }
  if (section.kind === "BULLETS") return { ...base, content: bulletsToRich(section.content.bullets) }
  if (section.kind === "SUBTOPICS") return { ...base, content: topicsToRich(section.content.topics, number) }
  return section
}

/** "13 Sep 2026, 11:05", in the viewer's time. */
function stamp(iso: string): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  return `${shortDay(iso)} ${date.getFullYear()}, ${time}`
}

/**
 * Asks before leaving with unsaved changes (§25.8), in a toast (the owner
 * asked for Sonner rather than the browser's box): Stay, or Leave without
 * saving. The ways out:
 *
 * 1. An in-app link is held before Next's own handler.
 * 2. Back: the first change pushes a copy of this page's history entry, so
 *    Back lands on the page's own entry, which is still this page, and the
 *    question is asked there. The copy goes back on at once, so a toast
 *    closed with its × still guards the next Back. Forward needs nothing:
 *    pushing the copy drops the entries ahead.
 * 3. A reload or a closed tab: the browser's own box, the only one allowed.
 *
 * Once nothing is unsaved the copy is spent quietly: Back steps over it and a
 * link takes its place, so the history never holds the page twice. Picking a
 * page several steps back from the Back button's list cannot be held; the
 * page has gone before it hears of it.
 */
const UNSAVED_TOAST = "minutes-unsaved-changes"

function useLeaveGuard(active: boolean) {
  const router = useRouter()
  const activeRef = useRef(active)
  /** The copy of this page's entry is on top of the history, and the browser is on it. */
  const armed = useRef(false)
  /** Captured before the guard adds its own duplicate history entry. */
  const openedDirectly = useRef(false)

  useEffect(() => {
    activeRef.current = active
    if (!active) {
      // Saved or discarded: the question no longer applies.
      toast.dismiss(UNSAVED_TOAST)
      return
    }
    if (armed.current) return
    // `pushState` increases history.length, so this must be read before the
    // duplicate is added. A page opened in a new tab otherwise looks as if it
    // had somewhere for Back to go when the writer chooses Leave.
    openedDirectly.current = window.history.length === 1
    // Next's own state goes with the copy, so its router takes it as one of its entries.
    window.history.pushState(window.history.state, "", window.location.href)
    armed.current = true
  }, [active])

  useEffect(() => {
    const pageUrl = window.location.href

    const ask = (leave: () => void) =>
      toast("You have changes that are not saved", {
        id: UNSAVED_TOAST,
        description: "Leave this page and lose them, or stay and press Save.",
        duration: Infinity,
        action: { label: "Leave without saving", onClick: leave },
        cancel: { label: "Stay", onClick: () => undefined },
      })

    /** Goes to a link's page. With the copy on top, the new page takes its place. */
    const go = (to: string) => {
      const replace = armed.current
      armed.current = false
      if (replace) router.replace(to)
      else router.push(to)
    }

    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!activeRef.current) return
      event.preventDefault()
      event.returnValue = ""
    }

    const click = (event: MouseEvent) => {
      if (!activeRef.current && !armed.current) return
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return
      if (anchor.origin !== window.location.origin || anchor.pathname === window.location.pathname) return
      event.preventDefault()
      event.stopPropagation()
      const to = `${anchor.pathname}${anchor.search}${anchor.hash}`
      if (activeRef.current) ask(() => go(to))
      else go(to)
    }

    const popState = () => {
      if (!armed.current) return
      armed.current = false
      // Several steps back at once: already gone, nothing to hold.
      if (window.location.href !== pageUrl) return
      if (!activeRef.current) {
        // Nothing unsaved: step over the spent copy to where Back was going.
        window.history.back()
        return
      }
      window.history.pushState(window.history.state, "", pageUrl)
      armed.current = true
      ask(() => {
        armed.current = false
        // Back past the copy and this page's own entry; with no earlier page,
        // to the list, in the copy's place.
        if (openedDirectly.current) router.replace("/sales/meetings/minutes")
        else window.history.go(-2)
      })
    }

    window.addEventListener("beforeunload", beforeUnload)
    window.addEventListener("popstate", popState)
    document.addEventListener("click", click, true)
    return () => {
      window.removeEventListener("beforeunload", beforeUnload)
      window.removeEventListener("popstate", popState)
      document.removeEventListener("click", click, true)
      toast.dismiss(UNSAVED_TOAST)
    }
  }, [router])
}

// ── the page ─────────────────────────────────────────────────────────────────

function BackLink() {
  return (
    <Link
      href="/sales/meetings/minutes"
      className="mb-3 inline-flex items-center gap-1 pointer-coarse:py-3 text-caption font-bold text-ink-muted hover:text-ink-body hover:underline"
    >
      <RiArrowLeftLine className="size-4" aria-hidden />
      Meeting Minutes
    </Link>
  )
}

export function MinutesEditor({ minutesId }: { minutesId: string }) {
  const { accessToken, status } = useSession()
  const query = useQuery({
    queryKey: salesKeys.minutes(minutesId),
    queryFn: () => getMinutes(accessToken!, minutesId),
    enabled: status === "authenticated" && !!accessToken,
  })

  if (status === "loading" || query.isPending) {
    return (
      <>
        <BackLink />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4 rounded-md border border-line bg-surface px-5 py-5">
            <Skeleton className="mx-auto h-5 w-72" />
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      </>
    )
  }

  // Only when there is nothing to show. A refresh that fails later (on focus,
  // on reconnect) keeps the page and what is typed on it: TanStack keeps the
  // last good copy, and the page says it may be out of date.
  if (!query.data) {
    // The server's own sentence: "Those minutes do not exist, or are not yours".
    return (
      <>
        <BackLink />
        <PanelAlert>{toMessage(query.error)}</PanelAlert>
        <Button onClick={() => query.refetch()} className={`mt-3 ${OUTLINE}`}>
          Try again
        </Button>
      </>
    )
  }

  return (
    <MinutesDocument
      key={query.data.id}
      detail={query.data}
      refreshError={query.isError ? toMessage(query.error) : null}
      onRetry={() => query.refetch()}
    />
  )
}

function MinutesDocument({
  detail,
  refreshError,
  onRetry,
}: {
  detail: SalesMinutesDetail
  /** A refresh failed after the page loaded; the page stays, and says so. */
  refreshError: string | null
  onRetry: () => void
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const router = useRouter()
  const docKey = salesKeys.minutes(detail.id)

  const [draft, setDraft] = useState<Draft>(() => draftOf(detail))
  const [baseline, setBaseline] = useState(() => JSON.stringify(bodyOf(draftOf(detail))))
  const dirty = JSON.stringify(bodyOf(draft)) !== baseline
  useLeaveGuard(dirty)

  const refreshLists = () => {
    for (const key of planWriteKeys()) queryClient.invalidateQueries({ queryKey: key })
  }

  // ── save ──
  const [saveError, setSaveError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => saveMinutes(accessToken!, detail.id, bodyOf(draft)),
    onSuccess: (saved) => {
      queryClient.setQueryData(docKey, saved)
      // The server's copy, cleaned of blank rows and with any tasks it made.
      // It can replace the draft only because nothing could be typed while
      // the save was out: the writing column is inert (below).
      const next = draftOf(saved)
      setDraft(next)
      setBaseline(JSON.stringify(bodyOf(next)))
      refreshLists()
    },
    // Verbatim: a refused preparer is named in the server's sentence.
    onError: (err) => setSaveError(toMessage(err)),
  })

  function submit() {
    setSaveError(null)
    if (draft.sections.some((section) => !section.heading.trim())) {
      setSaveError("Give every section a heading.")
      return
    }
    // A Switch still waiting in its toast would change a section after the
    // save had read it, so open questions are closed first.
    toast.dismiss()
    save.mutate()
  }

  // ── the requirement question ──
  const [dealOpen, setDealOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const answer = useMutation({
    mutationFn: (found: boolean) => answerMinutesRequirement(accessToken!, detail.id, found),
    onSuccess: (next, found) => {
      // Only the answer changes; the draft on the page is left as it is.
      queryClient.setQueryData(docKey, next)
      if (found) setDealOpen(true)
      else setTaskOpen(true)
    },
  })

  // ── PDFs ──
  const [previewing, setPreviewing] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  async function openPreview() {
    setPdfError(null)
    // Opened on the click itself: a window opened after the wait is what a
    // pop-up blocker stops. If one is stopped anyway, the preview downloads.
    const win = window.open("", "_blank")
    setPreviewing(true)
    try {
      const blob = await previewMinutes(accessToken!, detail.id)
      if (win) {
        const url = URL.createObjectURL(blob)
        win.location.href = url
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      } else {
        downloadBlob(blob, `DRAFT ${detail.fileName}`)
      }
    } catch (err) {
      win?.close()
      setPdfError(toMessage(err))
    } finally {
      setPreviewing(false)
    }
  }

  const [sendOpen, setSendOpen] = useState(false)
  const copy = useMutation({
    mutationFn: async (send: { id: string; fileName: string }) =>
      downloadBlob(await getSentMinutesCopy(accessToken!, send.id), send.fileName),
    onError: (err) => setPdfError(toMessage(err)),
  })

  // ── delete ──
  const [deleteOpen, setDeleteOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () => deleteMinutes(accessToken!, detail.id),
    onSuccess: () => {
      refreshLists()
      queryClient.removeQueries({ queryKey: docKey })
      router.replace("/sales/meetings/minutes")
    },
  })

  const blockers = [
    dirty ? "Save your changes first. The PDF is made from what is saved." : null,
    detail.asksRequirement && detail.requirementFound === null
      ? "Say whether a requirement was found, above the sections."
      : null,
    detail.preparers.length === 0 ? "Name who prepared the minutes, under Prepared by, and save." : null,
  ].filter((line): line is string => line !== null)

  const setSections = (update: (sections: SectionDraft[]) => SectionDraft[]) =>
    setDraft((d) => ({ ...d, sections: update(d.sections) }))

  return (
    <>
      <BackLink />
      <PageHeader
        kicker="Sales"
        title={detail.title}
        sub={`${detail.subtitle} · ${meetingWhen(detail.meeting.scheduledAt)}`}
      />

      {refreshError ? (
        <div className="mb-4 grid gap-2 sm:flex sm:items-start">
          <div className="min-w-0 flex-1">
            <PanelAlert>
              The latest copy could not be loaded, so this page may be out of date. What you typed is still here.{" "}
              {refreshError}
            </PanelAlert>
          </div>
          <Button type="button" onClick={onRetry} className={OUTLINE}>
            Try again
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Nothing can be typed while a save is out. The save puts the
            server's copy back on the page, so anything typed meanwhile would
            vanish under "All changes saved". */}
        <div
          inert={save.isPending}
          aria-busy={save.isPending}
          className={`grid min-w-0 content-start gap-4 transition-opacity motion-reduce:transition-none ${save.isPending ? "opacity-60" : ""}`}
        >
          <HeaderCard detail={detail} draft={draft} setDraft={setDraft} />
          <AttendeesCard detail={detail} />
          {detail.asksRequirement ? (
            <RequirementCard
              detail={detail}
              pending={answer.isPending}
              error={answer.error ? toMessage(answer.error) : null}
              onAnswer={(found) => {
                // The answer already given only opens its form again: nothing
                // is saved twice, and History gets no second line.
                if (found !== detail.requirementFound) answer.mutate(found)
                else if (found) setDealOpen(true)
                else setTaskOpen(true)
              }}
            />
          ) : null}
          <SectionsCard sections={draft.sections} setSections={setSections} />
          <PreparersCard
            preparers={draft.preparers}
            companyName={detail.companyName}
            onChange={(preparers) => setDraft((d) => ({ ...d, preparers }))}
          />
        </div>

        <aside className="grid content-start gap-4 lg:sticky lg:top-4 lg:self-start">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-sm font-bold">This document</span>
              <Tag label={MINUTES_STATUS_LABEL[detail.status]} tone={MINUTES_STATUS_TONE[detail.status]} />
            </div>
            <p className={`mt-1 text-caption ${TONE.muted}`}>
              {detail.lastSentAt ? `Last sent ${stamp(detail.lastSentAt)}` : "Not sent yet"}
            </p>

            {saveError ? (
              <div className="mt-3">
                <FormError>{saveError}</FormError>
              </div>
            ) : null}
            <div className="mt-3 grid gap-2">
              <Button type="button" onClick={submit} disabled={!dirty || save.isPending} className={PRIMARY}>
                {save.isPending ? "Saving…" : dirty ? "Save" : "All changes saved"}
              </Button>
              {dirty ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={save.isPending}
                  onClick={() => {
                    setDraft(draftOf(detail))
                    setSaveError(null)
                  }}
                  className={QUIET}
                >
                  Discard changes
                </Button>
              ) : null}
            </div>

            <div className="mt-4 grid gap-2 border-t border-surface-sunken pt-4">
              <Button type="button" onClick={openPreview} disabled={dirty || previewing} className={OUTLINE}>
                <RiEyeLine className="size-4" aria-hidden />
                {previewing ? "Making the preview…" : "Preview"}
              </Button>
              <Button type="button" onClick={() => setSendOpen(true)} disabled={blockers.length > 0} className={OUTLINE}>
                <RiDownload2Line className="size-4" aria-hidden />
                Download for sending
              </Button>
              {blockers.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-4 text-caption leading-relaxed text-warning">
                  {blockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              <p className={`text-caption leading-relaxed ${TONE.muted}`}>
                Preview marks every page DRAFT. Download for sending keeps that exact copy here and marks the minutes
                sent. You send it from your own email; the app does not email the customer.
              </p>
              {pdfError ? <FormError>{pdfError}</FormError> : null}
            </div>
          </Card>

          <Card title="Sent copies">
            {detail.sends.length === 0 ? (
              <p className={`text-caption ${TONE.muted}`}>None yet. Each copy you download for sending is kept here.</p>
            ) : (
              <ul className="grid gap-2.5">
                {detail.sends.map((send) => (
                  <li key={send.id} className="flex items-start justify-between gap-2 text-caption">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink-body">{stamp(send.sentAt)}</div>
                      <div className={TONE.muted}>
                        {[send.sentByName, send.sentTo ? `to ${send.sentTo}` : null].filter(Boolean).join(", ")}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={copy.isPending}
                      onClick={() => copy.mutate(send)}
                      className="h-auto shrink-0 px-2 py-1 text-caption font-bold text-ink-soft hover:bg-surface-hover"
                    >
                      Download
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="History">
            {detail.history.length === 0 ? (
              <p className={`text-caption ${TONE.muted}`}>Nothing yet.</p>
            ) : (
              <ul className="grid gap-2">
                {detail.history.map((line) => (
                  <li key={line.id} className="text-caption">
                    <div className="font-semibold text-ink-body">{line.text}</div>
                    <div className={TONE.muted}>{[line.byName, stamp(line.at)].filter(Boolean).join(" · ")}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {detail.canDelete ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteOpen(true)}
              className="h-auto justify-self-start rounded-md px-3 py-2 text-caption font-bold text-ink-muted hover:bg-danger-tint hover:text-danger"
            >
              <RiDeleteBinLine className="size-4" aria-hidden />
              Delete these minutes
            </Button>
          ) : null}
        </aside>
      </div>

      <SendDialog
        detail={detail}
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        onSent={() => {
          setSendOpen(false)
          queryClient.invalidateQueries({ queryKey: docKey })
          refreshLists()
        }}
      />

      <OpportunityFormDialog
        open={dealOpen}
        onOpenChange={setDealOpen}
        accountId={detail.meeting.salesAccountId}
        fromMeeting={{ id: detail.meeting.id, title: detail.meeting.title }}
        onCreated={() => queryClient.invalidateQueries({ queryKey: docKey })}
      />
      <TaskFormDialog
        open={taskOpen}
        onOpenChange={setTaskOpen}
        accountId={detail.meeting.salesAccountId}
        meetingId={detail.meeting.id}
        start={{ title: `Follow up with ${detail.meeting.salesAccountName}`, dueOn: inDays(FOLLOW_UP_DAYS) }}
      />
      <ConfirmDeleteDialog
        open={deleteOpen}
        what="these minutes"
        pending={remove.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}

// ── cards ────────────────────────────────────────────────────────────────────

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5.5 sm:py-5">
      {title ? <Heading level="section" className="mb-3">{title}</Heading> : null}
      {children}
    </section>
  )
}

/** The header as the PDF prints it, with the two lines the meeting cannot supply typed in. */
function HeaderCard({
  detail,
  draft,
  setDraft,
}: {
  detail: SalesMinutesDetail
  draft: Draft
  setDraft: React.Dispatch<React.SetStateAction<Draft>>
}) {
  const note = draft.meetingWithNote.trim()
  // Purpose and Meeting With are typed below, so they are shown there instead.
  const lines = detail.header.filter((line) => line.label !== "Purpose" && line.label !== "Meeting With")
  return (
    <Card>
      <Heading level="section" className="text-center text-balance">{detail.title}</Heading>
      <p className={`mt-0.5 text-center text-body-sm ${TONE.muted}`}>{detail.subtitle}</p>
      <dl className="mt-4 grid gap-1 text-body-sm">
        {lines.map((line) => (
          <div key={line.label}>
            <dt className="inline font-bold">{line.label}:</dt> <dd className="inline">{line.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field
          label="Meeting With"
          htmlFor="minutes-with"
          hint={`Prints as “${detail.meeting.salesAccountName}${note ? `, ${note}` : ""}”.`}
          help="The account's name comes from the meeting. Add a line only when it helps, like IT Department."
        >
          <Input
            id="minutes-with"
            value={draft.meetingWithNote}
            placeholder="IT Department"
            onChange={(e) => setDraft((d) => ({ ...d, meetingWithNote: e.target.value }))}
          />
        </Field>
        <Field label="Purpose" htmlFor="minutes-purpose" hint="Optional.">
          <Input
            id="minutes-purpose"
            value={draft.purpose}
            onChange={(e) => setDraft((d) => ({ ...d, purpose: e.target.value }))}
          />
        </Field>
      </div>
      <p className={`mt-3 text-caption leading-relaxed ${TONE.muted}`}>
        The date, time, place and people come from the meeting, and stay in step with it until the minutes are sent.
        To change them,{" "}
        <Link href={`/sales/accounts/${detail.meeting.salesAccountId}`} className="font-semibold underline">
          edit the meeting on its account
        </Link>
        .
      </p>
    </Card>
  )
}

function AttendeesCard({ detail }: { detail: SalesMinutesDetail }) {
  const named = (a: SalesMinutesDetail["attendees"][number]) => (a.designation ? `${a.name} (${a.designation})` : a.name)
  const groups = [
    { label: `From ${detail.meeting.salesAccountName}`, people: detail.attendees.filter((a) => a.side === "THEIRS") },
    { label: `From ${detail.companyName}`, people: detail.attendees.filter((a) => a.side === "OURS") },
  ].filter((group) => group.people.length > 0)
  return (
    <Card title="Attendees">
      {groups.length === 0 ? (
        <p className={`text-caption ${TONE.muted}`}>Nobody is listed on the meeting.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((group) => (
            <div key={group.label}>
              <div className="text-caption font-bold">{group.label}:</div>
              <ul className="mt-1 list-disc pl-5 text-caption leading-relaxed">
                {group.people.map((person, i) => (
                  <li key={`${person.name}-${i}`}>{named(person)}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className={`mt-3 text-caption ${TONE.muted}`}>
        From the meeting. Somebody who did not come is taken off the meeting itself.
      </p>
    </Card>
  )
}

/** The requirement question (§25.6), for a meeting with no deal. */
function RequirementCard({
  detail,
  pending,
  error,
  onAnswer,
}: {
  detail: SalesMinutesDetail
  pending: boolean
  error: string | null
  /** Pressing the answer already given opens its form again (the deal or the task). */
  onAnswer: (found: boolean) => void
}) {
  const found = detail.requirementFound
  // A deal already came out of this meeting: a second press must not make another.
  const dealMade = detail.originatedDeals.length > 0
  const choice = (value: boolean) =>
    found === value
      ? "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
      : "h-9 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"
  return (
    <Card title="Was a requirement found?">
      <p className={`text-caption leading-relaxed ${TONE.muted}`}>
        This meeting has no Opportunity yet. Say whether the customer has a requirement. Yes makes an
        Opportunity from this meeting. No makes a follow-up task. You must answer before you send. The
        answer is fixed once the minutes are sent.
      </p>
      {detail.requirementLocked ? (
        <p className="mt-3 text-caption font-semibold">
          {found ? "Yes, a requirement was found." : "No requirement was found."}
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              aria-pressed={found === true}
              disabled={pending || (found === true && dealMade)}
              onClick={() => onAnswer(true)}
              className={choice(true)}
            >
              Yes, a requirement
            </Button>
            <Button
              type="button"
              aria-pressed={found === false}
              disabled={pending}
              onClick={() => onAnswer(false)}
              className={choice(false)}
            >
              No requirement
            </Button>
          </div>
          {found === false ? (
            <p className={`mt-2 text-caption ${TONE.muted}`}>
              Answered: no requirement. Press No requirement again to open the follow-up task form.
            </p>
          ) : found === true && !dealMade ? (
            <p className={`mt-2 text-caption ${TONE.muted}`}>
              Answered: a requirement was found. Press Yes, a requirement again to open the Opportunity form.
            </p>
          ) : null}
        </>
      )}
      {detail.originatedDeals.length > 0 ? (
        <p className="mt-3 text-caption">
          {detail.originatedDeals.length > 1 ? "Opportunities" : "Opportunity"} made from this meeting:{" "}
          {detail.originatedDeals.map((deal, i) => (
            <span key={deal.id}>
              {i > 0 ? ", " : ""}
              <Link href={`/sales/opportunities/${deal.id}`} className="font-semibold underline">
                {deal.serial} · {deal.name}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
      {error ? (
        <div className="mt-3">
          <FormError>{error}</FormError>
        </div>
      ) : null}
    </Card>
  )
}

function SectionsCard({
  sections,
  setSections,
}: {
  sections: SectionDraft[]
  setSections: (update: (sections: SectionDraft[]) => SectionDraft[]) => void
}) {
  const [newHeading, setNewHeading] = useState("")
  const [newKind, setNewKind] = useState<MinutesKind>("PARAGRAPHS")

  function add() {
    if (!newHeading.trim()) return
    setSections((list) => [...list, { ...emptyContent(newKind), heading: newHeading.trim(), key: newKey() }])
    setNewHeading("")
  }

  return (
    <Card title="Sections">
      <p className={`-mt-1 mb-3 text-caption leading-relaxed ${TONE.muted}`}>
        Numbered in the PDF by their order; an empty section is left out. To make words bold, put two stars on each
        side: **like this**. For more, like italics, lists or a table, switch a section to formatted text and use its
        toolbar.
      </p>
      <div className="grid gap-3">
        {sections.map((section, index) => (
          <SectionCard
            key={section.key}
            section={section}
            number={index + 1}
            first={index === 0}
            last={index === sections.length - 1}
            onChange={(next) => setSections((list) => list.map((s) => (s.key === section.key ? next : s)))}
            onMove={(delta) => setSections((list) => move(list, index, delta))}
            onRemove={() => setSections((list) => list.filter((s) => s.key !== section.key))}
            onSwitch={() =>
              setSections((list) => list.map((s, i) => (s.key === section.key ? toRichSection(s, i + 1) : s)))
            }
          />
        ))}
      </div>

      <div className="mt-4 grid gap-2 border-t border-surface-sunken pt-4 sm:grid-cols-[minmax(0,1fr)_14rem_auto]">
        <Input
          aria-label="Heading of a new section"
          placeholder="Add a section, like Client Feedback"
          value={newHeading}
          onChange={(e) => setNewHeading(e.target.value)}
        />
        <Select value={newKind} onValueChange={(v) => v && setNewKind(v as MinutesKind)}>
          <SelectTrigger aria-label="What the new section holds" className="w-full">
            <SelectValue>{(v: string | null) => MINUTES_KIND_LABEL[(v ?? newKind) as MinutesKind]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {MINUTES_KIND_LABEL[kind]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" onClick={add} disabled={!newHeading.trim()} className={OUTLINE}>
          <RiAddLine className="size-4" aria-hidden />
          Add
        </Button>
      </div>
    </Card>
  )
}

function SectionCard({
  section,
  number,
  first,
  last,
  onChange,
  onMove,
  onRemove,
  onSwitch,
}: {
  section: SectionDraft
  number: number
  first: boolean
  last: boolean
  onChange: (next: SectionDraft) => void
  onMove: (delta: number) => void
  onRemove: () => void
  /** Turns this section into formatted text, as it stands when pressed. */
  onSwitch: () => void
}) {
  /**
   * Paragraphs, bullets and sub-topics can become formatted text, keeping what
   * was typed (the owner's change, 2026-09-15). One way only: turning a
   * formatted document back into plain paragraphs would drop what cannot be
   * said in them. The Next Steps table stays a table; its task tick reads it.
   */
  function switchToRich() {
    if (section.kind === "TABLE" || section.kind === "RICH") return
    const name = section.heading.trim() || `section ${number}`
    // Asked in a toast (the owner asked for Sonner rather than the browser's
    // box). Nothing changes until Switch is pressed, and the switch converts
    // the section as it is then, not as it was when the toast opened.
    toast(`Switch “${name}” to formatted text?`, {
      id: `switch-${section.key}`,
      description: "What is typed carries over and the toolbar appears. It cannot be switched back.",
      duration: Infinity,
      action: { label: "Switch", onClick: onSwitch },
      cancel: { label: "Cancel", onClick: () => undefined },
    })
  }

  return (
    <div className="rounded-md border border-surface-sunken px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-5 text-body-sm font-bold text-ink-muted tabular-nums">{number}.</span>
        <Input
          aria-label={`Heading of section ${number}`}
          value={section.heading}
          onChange={(e) => onChange({ ...section, heading: e.target.value })}
          className="h-9 min-w-[10rem] flex-1 font-semibold"
        />
        <span className={`text-caption ${TONE.muted}`}>{MINUTES_KIND_LABEL[section.kind]}</span>
        {section.kind === "PARAGRAPHS" || section.kind === "BULLETS" || section.kind === "SUBTOPICS" ? (
          <Button type="button" variant="ghost" onClick={switchToRich} className={ADD}>
            Switch to formatted text
          </Button>
        ) : null}
        <div className="flex items-center">
          <IconButton label="Move up" disabled={first} onClick={() => onMove(-1)}>
            <RiArrowUpLine className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Move down" disabled={last} onClick={() => onMove(1)}>
            <RiArrowDownLine className="size-4" aria-hidden />
          </IconButton>
          <IconButton label={`Remove ${section.heading || `section ${number}`}`} onClick={onRemove}>
            <RiDeleteBinLine className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>
      <div className="mt-3 pl-0 sm:pl-7">
        {section.kind === "PARAGRAPHS" ? (
          <ParagraphsEditor
            paragraphs={section.content.paragraphs}
            onChange={(paragraphs) => onChange({ ...section, content: { paragraphs } })}
          />
        ) : section.kind === "BULLETS" ? (
          <BulletsEditor bullets={section.content.bullets} onChange={(bullets) => onChange({ ...section, content: { bullets } })} />
        ) : section.kind === "SUBTOPICS" ? (
          <TopicsEditor
            number={number}
            topics={section.content.topics}
            onChange={(topics) => onChange({ ...section, content: { topics } })}
          />
        ) : section.kind === "RICH" ? (
          <RichTextEditor
            label={`Text of section ${number}`}
            value={section.content}
            onChange={(content) => onChange({ ...section, content })}
          />
        ) : (
          <TableEditor rows={section.content.rows} onChange={(rows) => onChange({ ...section, content: { rows } })} />
        )}
      </div>
    </div>
  )
}

// ── content editors ──────────────────────────────────────────────────────────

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

function ParagraphsEditor({ paragraphs, onChange }: { paragraphs: string[]; onChange: (next: string[]) => void }) {
  // One box is always there to type in; an untouched one is not a change.
  const list = paragraphs.length > 0 ? paragraphs : [""]
  return (
    <div className="grid gap-2">
      {list.map((paragraph, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <Textarea
            aria-label={`Paragraph ${i + 1}`}
            value={paragraph}
            rows={3}
            onChange={(e) => onChange(replaceAt(list, i, e.target.value))}
          />
          {list.length > 1 ? (
            <IconButton label={`Remove paragraph ${i + 1}`} onClick={() => onChange(removeAt(list, i))}>
              <RiCloseLine className="size-4" aria-hidden />
            </IconButton>
          ) : null}
        </div>
      ))}
      <Button type="button" variant="ghost" onClick={() => onChange([...list, ""])} className={`justify-self-start ${ADD}`}>
        <RiAddLine className="size-3.5" aria-hidden />
        Add a paragraph
      </Button>
    </div>
  )
}

/** Bullets two levels deep, • and o, as the documents have them. */
function BulletsEditor({ bullets, onChange }: { bullets: MinutesBullet[]; onChange: (next: MinutesBullet[]) => void }) {
  const list = bullets.length > 0 ? bullets : [{ text: "", sub: [] }]
  const update = (i: number, next: MinutesBullet) => onChange(replaceAt(list, i, next))
  return (
    <div className="grid gap-1.5">
      {list.map((bullet, i) => (
        <div key={i} className="grid gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="w-3 text-center text-ink-muted" aria-hidden>
              •
            </span>
            <Input
              aria-label={`Bullet point ${i + 1}`}
              value={bullet.text}
              onChange={(e) => update(i, { ...bullet, text: e.target.value })}
              className="h-9"
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => update(i, { ...bullet, sub: [...bullet.sub, ""] })}
              className={`shrink-0 ${ADD}`}
            >
              Add a sub-point
            </Button>
            {list.length > 1 ? (
              <IconButton label={`Remove bullet point ${i + 1}`} onClick={() => onChange(removeAt(list, i))}>
                <RiCloseLine className="size-4" aria-hidden />
              </IconButton>
            ) : null}
          </div>
          {bullet.sub.map((sub, j) => (
            <div key={j} className="flex items-center gap-1.5 pl-6">
              <span className="w-3 text-center text-caption text-ink-muted" aria-hidden>
                o
              </span>
              <Input
                aria-label={`Sub-point ${j + 1} of bullet point ${i + 1}`}
                value={sub}
                onChange={(e) => update(i, { ...bullet, sub: replaceAt(bullet.sub, j, e.target.value) })}
                className="h-9"
              />
              <IconButton
                label={`Remove sub-point ${j + 1}`}
                onClick={() => update(i, { ...bullet, sub: removeAt(bullet.sub, j) })}
              >
                <RiCloseLine className="size-4" aria-hidden />
              </IconButton>
            </div>
          ))}
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        onClick={() => onChange([...list, { text: "", sub: [] }])}
        className={`justify-self-start ${ADD}`}
      >
        <RiAddLine className="size-3.5" aria-hidden />
        Add a bullet point
      </Button>
    </div>
  )
}

/** Numbered sub-topics: 2.1, 2.2, each with an optional line of text and its own bullets. */
function TopicsEditor({
  number,
  topics,
  onChange,
}: {
  number: number
  topics: MinutesTopic[]
  onChange: (next: MinutesTopic[]) => void
}) {
  const list = topics.length > 0 ? topics : [{ title: "", text: "", bullets: [] }]
  const update = (i: number, next: MinutesTopic) => onChange(replaceAt(list, i, next))
  return (
    <div className="grid gap-3">
      {list.map((topic, i) => (
        <div key={i} className="grid gap-2 rounded-md bg-surface-subtle px-3 py-3">
          <div className="flex items-center gap-1.5">
            <span className="w-8 text-caption font-bold text-ink-muted tabular-nums">
              {number}.{i + 1}
            </span>
            <Input
              aria-label={`Title of sub-topic ${number}.${i + 1}`}
              placeholder="Sub-topic, like Network Infrastructure"
              value={topic.title}
              onChange={(e) => update(i, { ...topic, title: e.target.value })}
              className="h-9 bg-surface font-semibold"
            />
            {list.length > 1 ? (
              <IconButton label={`Remove sub-topic ${number}.${i + 1}`} onClick={() => onChange(removeAt(list, i))}>
                <RiCloseLine className="size-4" aria-hidden />
              </IconButton>
            ) : null}
          </div>
          <Textarea
            aria-label={`Text of sub-topic ${number}.${i + 1}`}
            placeholder="A line of text, if it needs one"
            value={topic.text}
            rows={2}
            onChange={(e) => update(i, { ...topic, text: e.target.value })}
            className="bg-surface"
          />
          <BulletsEditor bullets={topic.bullets} onChange={(bullets) => update(i, { ...topic, bullets })} />
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        onClick={() => onChange([...list, { title: "", text: "", bullets: [] }])}
        className={`justify-self-start ${ADD}`}
      >
        <RiAddLine className="size-3.5" aria-hidden />
        Add a sub-topic
      </Button>
    </div>
  )
}

/**
 * The Next Steps table. The columns are fixed (§25.19, §25.21). A row can also
 * become a task for the writer (§25.5): ticked here, made on Save, and then
 * linked to the row for good. The row's Status is typed, and is not kept in
 * step with the task.
 */
function TableEditor({ rows, onChange }: { rows: MinutesTableRowBody[]; onChange: (next: MinutesTableRowBody[]) => void }) {
  const blank: MinutesTableRowBody = { actionItem: "", responsible: "", status: "", taskId: null }
  const list = rows.length > 0 ? rows : [blank]
  const update = (i: number, next: MinutesTableRowBody) => onChange(replaceAt(list, i, next))
  return (
    <div className="grid gap-2">
      <div className="hidden gap-2 text-caption font-bold tracking-wide text-ink-muted uppercase sm:grid sm:grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_2rem]">
        <span>SL</span>
        <span>Action item</span>
        <span>Responsible person/team</span>
        <span>Status</span>
        <span />
      </div>
      {list.map((row, i) => (
        <div key={i} className="grid gap-1.5 rounded-md border border-surface-sunken p-2 sm:border-0 sm:p-0">
          <div className="grid items-center gap-2 sm:grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_2rem]">
            <span className="text-caption font-bold text-ink-muted tabular-nums">{i + 1}</span>
            <Input
              aria-label={`Action item ${i + 1}`}
              value={row.actionItem}
              onChange={(e) => update(i, { ...row, actionItem: e.target.value })}
              className="h-9"
            />
            <Input
              aria-label={`Who is responsible for action item ${i + 1}`}
              placeholder="Bytespate Limited, Both Parties…"
              value={row.responsible}
              onChange={(e) => update(i, { ...row, responsible: e.target.value })}
              className="h-9"
            />
            <Input
              aria-label={`Status of action item ${i + 1}`}
              value={row.status}
              onChange={(e) => update(i, { ...row, status: e.target.value })}
              className="h-9"
            />
            {list.length > 1 ? (
              <IconButton label={`Remove action item ${i + 1}`} onClick={() => onChange(removeAt(list, i))}>
                <RiCloseLine className="size-4" aria-hidden />
              </IconButton>
            ) : (
              <span />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:pl-10">
            {row.taskId ? (
              <span className="inline-flex items-center gap-1.5 text-caption text-ink-soft">
                <Tag label="Task made" tone="green" />A task was made from this row.
              </span>
            ) : (
              <>
                <CheckboxField
                  label="Also make it a task for me"
                  checked={!!row.newTask}
                  disabled={!row.actionItem.trim()}
                  onChange={(on) =>
                    update(i, { ...row, newTask: on ? { dueOn: inDays(FOLLOW_UP_DAYS) } : undefined })
                  }
                />
                {row.newTask ? (
                  <label className="flex items-center gap-1.5 text-caption text-ink-soft">
                    Due
                    <Input
                      type="date"
                      value={row.newTask.dueOn}
                      onChange={(e) => update(i, { ...row, newTask: { dueOn: e.target.value } })}
                      className="h-8 w-40"
                    />
                    <span className={TONE.muted}>Made when you save.</span>
                  </label>
                ) : null}
              </>
            )}
          </div>
        </div>
      ))}
      <Button type="button" variant="ghost" onClick={() => onChange([...list, blank])} className={`justify-self-start ${ADD}`}>
        <RiAddLine className="size-3.5" aria-hidden />
        Add a row
      </Button>
    </div>
  )
}

/** Prepared by (§25.7, §25.15): the writer first; anyone in the hub can be added. */
function PreparersCard({
  preparers,
  companyName,
  onChange,
}: {
  preparers: PreparerDraft[]
  companyName: string
  onChange: (next: PreparerDraft[]) => void
}) {
  const { accessToken } = useSession()
  const [pick, setPick] = useState("")
  const options = useQuery({
    queryKey: salesKeys.meetingAttendees(),
    queryFn: () => listMeetingAttendeeOptions(accessToken!),
    enabled: !!accessToken,
  })
  const available = (options.data ?? []).filter((person) => !preparers.some((p) => p.employeeId === person.id))

  function add() {
    const person = available.find((p) => p.id === pick)
    if (!person) return
    onChange([...preparers, { employeeId: person.id, name: person.fullName, title: person.designation, titleExtra: "" }])
    setPick("")
  }

  return (
    <Card title="Prepared by">
      {preparers.length === 0 ? (
        <p className="text-caption leading-relaxed text-warning">
          Nobody yet. The minutes cannot be sent until somebody is named here.
        </p>
      ) : (
        <ul className="grid gap-3">
          {preparers.map((person, i) => (
            <li key={person.employeeId} className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] sm:items-start">
              <div className="text-caption leading-relaxed">
                <div className="font-bold text-ink-body">{person.name}</div>
                <div className={TONE.muted}>{person.title ?? "No job title on file"}</div>
                <div className={TONE.muted}>{companyName}</div>
              </div>
              <Input
                aria-label={`Extra line for ${person.name}`}
                placeholder="Extra line, like (Cloud & Cybersecurity)"
                value={person.titleExtra}
                onChange={(e) => onChange(replaceAt(preparers, i, { ...person, titleExtra: e.target.value }))}
                className="h-9"
              />
              <IconButton label={`Take ${person.name} off Prepared by`} onClick={() => onChange(removeAt(preparers, i))}>
                <RiCloseLine className="size-4" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-surface-sunken pt-4">
        {options.isError ? (
          <PanelAlert>
            <span className="flex flex-wrap items-center gap-2">
              <span>The people who can be added could not be loaded.</span>
              <Button
                type="button"
                variant="link"
                onClick={() => options.refetch()}
                className="h-auto p-0 text-caption font-bold text-danger underline"
              >
                Try again
              </Button>
            </span>
          </PanelAlert>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={pick} onValueChange={(v) => setPick(v ?? "")} disabled={options.isPending || available.length === 0}>
              <SelectTrigger aria-label="Somebody to add under Prepared by" className="w-full sm:w-72">
                <SelectValue>
                  {(v: string | null) =>
                    available.find((p) => p.id === v)?.fullName ??
                    (options.isPending
                      ? "Loading the people in the hub…"
                      : available.length === 0
                        ? "Everybody in the hub is already named"
                        : "Add somebody from the hub")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {available.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" onClick={add} disabled={!pick} className={OUTLINE}>
              <RiAddLine className="size-4" aria-hidden />
              Add
            </Button>
          </div>
        )}
        <p className={`mt-2 text-caption leading-relaxed ${TONE.muted}`}>
          Their job title comes from their HR record. The extra line prints under it, on these minutes only.
        </p>
      </div>
    </Card>
  )
}

/** Download for sending (§25.23, §25.24): keeps the copy, marks it sent, downloads the same file. */
function SendDialog({
  detail,
  open,
  onClose,
  onSent,
}: {
  detail: SalesMinutesDetail
  open: boolean
  onClose: () => void
  onSent: () => void
}) {
  const { accessToken } = useSession()
  // A Sales Admin can switch sending Minutes off for Sales Users. For looks
  // only: the server refuses it either way.
  const { can } = useSalesPermissions()
  const [sentTo, setSentTo] = useState("")
  const [error, setError] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: () => sendMinutes(accessToken!, detail.id, sentTo.trim() || null),
    onSuccess: (blob) => {
      downloadBlob(blob, detail.fileName)
      setSentTo("")
      onSent()
    },
    // Verbatim: "The minutes were changed while the PDF was being made…"
    onError: (err) => setError(toMessage(err)),
  })

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Download for sending</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-caption leading-relaxed text-ink-soft">
            This keeps this exact copy here, marks the minutes sent, and downloads the file. Send it from your own
            email: the app does not email the customer.
            {detail.lastSentAt ? " Every earlier copy stays listed." : ""}
          </p>
          <Field
            label="Sent to"
            htmlFor="minutes-sent-to"
            hint="Optional."
            help="Who you are sending it to, and how. For example: Md. Salim Reza, by email."
          >
            <Input id="minutes-sent-to" value={sentTo} onChange={(e) => setSentTo(e.target.value)} />
          </Field>
          {error ? <FormError>{error}</FormError> : null}
          <DialogFooter>
            <DialogActions
              pending={send.isPending}
              submitLabel="Download for sending"
              disabled={!can("minutes.send")}
              onCancel={onClose}
              onSubmit={() => {
                setError(null)
                send.mutate()
              }}
            />
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
