"use client"

import { RiDraftLine } from "@remixicon/react"

/** Shown at the top of a form that opened with a kept draft (lib/drafts.ts). */
export function DraftNotice({ onStartAgain }: { onStartAgain: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-surface-subtle px-3 py-2 text-caption text-ink-muted">
      <RiDraftLine className="size-3.5 shrink-0" aria-hidden />
      <span>What you typed last time is still here.</span>
      <button
        type="button"
        onClick={onStartAgain}
        className="font-bold text-ink-body underline underline-offset-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:py-2"
      >
        Start again
      </button>
    </p>
  )
}
