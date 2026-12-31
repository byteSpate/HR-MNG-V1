import type { ReactNode } from "react"
import Link from "next/link"
import {
  RiArchiveLine,
  RiCalendarCheckLine,
  RiFileList3Line,
  RiInboxLine,
  RiMoneyDollarCircleLine,
  RiShieldUserLine,
  RiTeamLine,
  RiToolsLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Tag } from "@/components/dashboard/tag"
import type { SubpageData, TableCell } from "@/components/dashboard/types"

/**
 * `AuditEntity` names to glyphs. Deliberately partial: an entity with no entry
 * renders no icon, so adding one server-side degrades to the old look instead
 * of to a question-mark box.
 */
const CELL_ICONS: Record<string, RemixiconComponentType> = {
  ASSET: RiArchiveLine,
  ASSET_ASSIGNMENT: RiArchiveLine,
  ASSET_REQUEST: RiInboxLine,
  ASSET_REPAIR: RiToolsLine,
  ASSET_RECOVERY: RiMoneyDollarCircleLine,
  PAYROLL_RUN: RiMoneyDollarCircleLine,
  PAYSLIP: RiFileList3Line,
  EMPLOYEE: RiTeamLine,
  USER: RiShieldUserLine,
  ATTENDANCE: RiCalendarCheckLine,
  LEAVE_REQUEST: RiCalendarCheckLine,
  EXPENSE_CLAIM: RiMoneyDollarCircleLine,
}

/** The inner content of one cell, without any row or card chrome around it. */
function CellBody({ cell }: { cell: TableCell }) {
  if (cell.node) return <>{cell.node}</>
  if (cell.tag) return <Tag label={cell.tag} tone={cell.tone ?? "neutral"} />
  const Icon = cell.icon ? CELL_ICONS[cell.icon] : undefined
  return (
    <div className="min-w-0">
      <div
        className="flex items-center gap-1.5 overflow-hidden text-body-sm text-ellipsis whitespace-nowrap"
        style={{ fontWeight: cell.weight ?? 400, color: "var(--color-ink-body)" }}
      >
        {Icon ? <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden /> : null}
        <span className="truncate">{cell.text}</span>
      </div>
      {/* `#6B7789`, not the old `#A5AFBE`: that was 2.2:1 against white, which
          is unreadable rather than quiet. This is the same grey one shade down,
          at 4.5:1. */}
      {cell.sub ? (
        <div className="mt-0.5 overflow-hidden text-caption text-ellipsis whitespace-nowrap text-ink-muted">
          {cell.sub}
        </div>
      ) : null}
    </div>
  )
}

/** A cell carrying nothing at all — rendered, it would be an orphan label. */
const isEmpty = (cell: TableCell) => !cell.text && !cell.tag && !cell.node

/**
 * A link stretched over the whole row or card (owner, 2026-10-18), so a click
 * anywhere opens the record. It is a real link, so a right-click or Ctrl+click
 * still opens a new tab. Buttons inside the row sit above it (`relative z-10`,
 * as RowActions does), so they keep their own job.
 */
/** Told when a row is about to be opened, so a list can load it early. */
export interface RowIntent {
  enter: (id: string) => void
  leave: () => void
  now: (id: string) => void
}

function RowLink({ href, row, intent }: { href: string; row: TableCell[]; intent?: RowIntent }) {
  return (
    <Link
      href={href}
      aria-label={`Open ${row[0]?.text ?? "this row"}`}
      onPointerEnter={intent ? (e) => e.pointerType === "mouse" && intent.enter(href) : undefined}
      onPointerLeave={intent?.leave}
      onFocus={intent ? () => intent.now(href) : undefined}
      // z-1 (owner, 2026-12-10): a cell with an entrance animation (rise-in,
      // fill-mode both) paints in its own layer above a z-auto link, so a
      // click right on an account name or an Opportunity number did nothing.
      // Buttons and links inside a row sit higher still, at z-10.
      className="absolute inset-0 z-1 rounded-md focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
    />
  )
}

export function DataTable({
  title,
  cols,
  headers,
  rows,
  action = "Export",
  actionHref,
  rowHrefs,
  rowGuides,
  headerNodes,
  rowIntent,
  footer,
  bare = false,
}: Pick<SubpageData, "cols" | "headers" | "rows"> & {
  /** Rich headers for the wide table, like sort buttons. `headers` still labels the phone cards. */
  headerNodes?: ReactNode[]
  /** One link per row, the same length as `rows`. Given, the whole row opens it. */
  rowHrefs?: (string | null)[]
  /** Names for the in-app guide, one per row. Works on rows that have a link. */
  rowGuides?: string[]
  title: string
  /** Given the row's link when a person is about to open it. */
  rowIntent?: RowIntent
  /** A line under the rows, like a total. */
  footer?: ReactNode
  /** No card of its own: the caller already drew one around it. */
  bare?: boolean
  action?: string
  /** Makes the action label navigate. Without it the label stays inert text,
      which is what every existing caller expects. */
  actionHref?: string
}) {
  return (
    <div data-guide="table" className={bare ? "px-4 pt-4 pb-4 sm:px-5 md:pt-1" : "rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5"}>
      {/* Callers that own their own heading (the settings panels, four of the
          attendance sections) pass both of these empty. Rendering the row
          anyway left an empty 15px bar plus its margin above the table. */}
      {title || action ? (
        <div className="mb-2 flex items-center justify-between gap-3">
          <div data-panel-title className="text-lead font-bold">{title}</div>
          {actionHref ? (
            <Link
              href={actionHref}
              className="shrink-0 text-caption font-semibold hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
            >
              {action}
            </Link>
          ) : (
            <span className="shrink-0 text-caption font-semibold">{action}</span>
          )}
        </div>
      ) : null}

      {/* Column names over nothing look broken. A caller that knows why its list is
          empty says so itself (PanelTable does) and never gets here. */}
      {rows.length === 0 ? (
        <p className="py-6 text-center text-body-sm text-ink-muted">Nothing to show here yet.</p>
      ) : (
      <>
      {/* md and up: the aligned grid. It iterates `rows.flat()` because the
          grid is one flat list of tracks.

          Stretched, not `items-center`. Each cell draws its own bottom border,
          so centring them made every box only as tall as its own content and
          parked that border wherever the content happened to end — a two-line
          cell ruled lower than a one-line one, and an empty header ruled
          highest of all. The row's dividers came out as a staircase. Stretching
          gives every cell in a row the same height; the inner `flex
          items-center` keeps the content vertically centred as before. */}
      <div className="hidden gap-x-4 md:grid" style={{ gridTemplateColumns: cols }}>
        {headers.map((header, i) => (
          // Indexed key: more than one header can be blank, and `key={header}`
          // makes those collide.
          <div
            key={`${header}-${i}`}
            className="flex min-w-0 items-end border-b border-line py-3 text-caption font-bold tracking-wide text-ink-muted uppercase [overflow-wrap:anywhere]"
          >
            {/* Wraps inside its own column: a long word must not run into the next one. */}
            {headerNodes?.[i] ?? header}
          </div>
        ))}
        {rowHrefs
          ? rows.map((row, r) => (
              // A subgrid row, so the row has a box to hover and to link,
              // while its cells still line up with the header tracks.
              <div key={r} data-guide={rowGuides?.[r]} className="relative col-span-full grid grid-cols-subgrid hover:bg-surface-subtle">
                {rowHrefs[r] ? <RowLink href={rowHrefs[r]!} row={row} intent={rowIntent} /> : null}
                {row.map((cell, c) => (
                  <div key={c} className="flex min-w-0 items-center border-b border-surface-sunken py-3">
                    <div className="min-w-0 flex-1">
                      <CellBody cell={cell} />
                    </div>
                  </div>
                ))}
              </div>
            ))
          : rows.flat().map((cell, i) => (
              <div key={i} className="flex min-w-0 items-center border-b border-surface-sunken py-3">
                <div className="min-w-0 flex-1">
                  <CellBody cell={cell} />
                </div>
              </div>
            ))}
      </div>

      {/* Below md: one block per row, so nobody swipes sideways to read a
          record. A line between them, not a box around each: the panel is a box already. Iterates `rows` un-flattened — a card needs its row bounds.
          The first cell becomes the card title; the rest become label/value
          pairs, the label coming from the header at the same index. */}
      <div className="flex flex-col divide-y divide-line md:hidden">
        {rows.map((row, r) => (
          <div key={r} data-guide={rowGuides?.[r]} className={`relative py-4 first:pt-0 last:pb-0 ${rowHrefs?.[r] ? "hover:bg-surface-subtle" : ""}`}>
            {rowHrefs?.[r] ? <RowLink href={rowHrefs[r]!} row={row} intent={rowIntent} /> : null}
            {row[0] && !isEmpty(row[0]) ? (
              <div className="mb-2">
                <CellBody cell={row[0]} />
              </div>
            ) : null}
            <div className="flex flex-col gap-1.5">
              {row.slice(1).map((cell, c) => {
                if (isEmpty(cell)) return null
                return (
                  <div key={c} className="flex items-start justify-between gap-3">
                    {/* `c + 1`, not `c`: slice(1) dropped the title cell. */}
                    <span className="shrink-0 pt-px text-caption font-bold tracking-wide text-ink-muted uppercase">
                      {headers[c + 1]}
                    </span>
                    <div className="min-w-0 text-right">
                      <CellBody cell={cell} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {footer}
      </>
      )}
    </div>
  )
}
