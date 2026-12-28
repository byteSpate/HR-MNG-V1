import type { ReactNode } from "react"
import type { RemixiconComponentType } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { Heading } from "@/components/ds/heading"

export function PageHeader({
  kicker,
  title,
  sub,
  cta,
  onCta,
  ctaGuide,
  aside,
  ctaIcon: CtaIcon,
}: {
  kicker: string
  title: string
  sub: string
  /** Omitted on pages whose actions live further down (payroll, expenses,
      settlements) — an empty string renders no button rather than a blank one. */
  cta?: string
  /**
   * What the button does. Until this existed the button was rendered with no
   * handler at all, so every page that passed `cta` got a primary action that
   * did nothing; the only caller doing so was the mock subpage, where nothing
   * was wired anyway. A `cta` without an `onCta` still renders inert, which is
   * what that caller expects.
   */
  onCta?: () => void
  /** The name of the button for the in-app guide. */
  ctaGuide?: string
  /**
   * A control that belongs to the whole page rather than to one section: the
   * attendance and operating-cost month steppers.
   *
   * Rendered beside `cta` rather than instead of it. Operating costs needs
   * both, and having the aside silently swallow the button would have meant
   * either dropping the period control or leaving "Record a bill" adrift above
   * the tabs, which is where it was.
   */
  aside?: ReactNode
  /** A small picture in front of the `cta` words. Optional: without one the button is unchanged. */
  ctaIcon?: RemixiconComponentType
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 pt-5 pb-4 sm:items-end sm:pt-6 sm:pb-5">
      <div>
        <div className="mb-1.5 text-caption font-bold tracking-widest text-ink-muted uppercase">{kicker}</div>
        {/* Sizes kept as they were until the owner approves the new type scale (Phase 3, Task 1). */}
        <Heading level="page" className="mb-1">{title}</Heading>
        <div className="text-body-sm text-ink-muted">{sub}</div>
      </div>
      {aside || cta ? (
        <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
          {aside}
          {cta ? (
            <Button
              onClick={onCta}
              data-guide={ctaGuide}
              className="h-9 shrink-0 rounded-md bg-action px-4 text-body-sm font-bold text-on-dark transition-transform hover:bg-action-hover active:translate-y-px motion-reduce:transition-none"
            >
              {CtaIcon ? <CtaIcon className="size-4" aria-hidden /> : null}
              {cta}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function MiniStat({
  label,
  value,
  sub,
  icon: Icon,
  index,
}: {
  label: string
  value: string
  sub: string
  /**
   * Optional, and the tile is unchanged without one. Every existing caller
   * predates it, so a required glyph would have meant inventing one for
   * tiles whose subject has no obvious picture.
   */
  icon?: RemixiconComponentType
  /**
   * Opt in to motion by passing the tile's place in its row. The tile then
   * rises in (260ms) after `index * 40ms`, capped at six steps so a long row
   * never keeps the last tile waiting, and lifts 1px on hover. Left out, the
   * tile is exactly what it was, so no other page changes.
   */
  index?: number
}) {
  const moving = index !== undefined
  return (
    <div
      data-stat
      className={
        moving
          ? "rise-in rounded-md border border-line bg-surface px-5 py-4 transition-[transform,box-shadow] duration-180 ease-out hover:-translate-y-px hover:shadow-lift motion-reduce:transition-none"
          : "rounded-md border border-line bg-surface px-5 py-4"
      }
      style={moving ? { animationDelay: `${Math.min(index, 6) * 40}ms` } : undefined}
    >
      <div className="flex items-center gap-1.5">
        {Icon ? <Icon className="size-3.5 shrink-0 text-ink-muted" aria-hidden /> : null}
        <div className="text-caption font-bold tracking-wide text-ink-muted uppercase">{label}</div>
      </div>
      <div className="font-heading mt-1.5 text-heading font-bold tracking-tight tabular-nums">
        {value}
      </div>
      <div className="mt-0.5 text-caption text-ink-muted">{sub}</div>
    </div>
  )
}
