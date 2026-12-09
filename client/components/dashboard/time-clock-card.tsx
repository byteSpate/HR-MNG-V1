"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import type { TimeClockState } from "@/lib/api/types"

/**
 * The ticking display is **seeded from the server's instant**, never from
 * `new Date()`.
 *
 * Lateness is decided server-side against the shift. A browser clock four
 * minutes fast would show "09:14, you're on time" while the server records
 * 09:17 and flags a late arrival the UI promised would not happen. What ticks
 * locally is the *elapsed* time since the payload arrived, added to the
 * server's own reading.
 */
function useServerClock(serverNow: string): Date {
  // Seeded with the server's own instant, so the first paint — including the
  // server render — is that value exactly, with no hydration mismatch and no
  // clock read during render.
  const [now, setNow] = useState(() => new Date(serverNow))

  useEffect(() => {
    const offset = new Date(serverNow).getTime() - Date.now()
    const tick = () => setNow(new Date(Date.now() + offset))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [serverNow])

  return now
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : null

export function TimeClockCard({
  state,
  pending,
  error,
  onCheckIn,
  onCheckOut,
}: {
  state: TimeClockState
  pending: boolean
  error: string | null
  onCheckIn: () => void
  onCheckOut: () => void
}) {
  const now = useServerClock(state.serverNow)
  const checkedInAt = clock(state.checkIn)

  return (
    <div className="flex min-w-0 flex-col gap-3.5 rounded-md bg-linear-to-br from-band to-band-mid p-4 text-band-ink sm:p-5.5">
      <div className="flex items-center justify-between">
        <div className="text-body-sm font-semibold text-band-muted">Time clock</div>
        <span
          className="rounded px-2.5 py-0.5 text-caption font-bold"
          style={{ background: state.checkedIn ? "var(--color-success-bright)" : "color-mix(in srgb, var(--color-band-ink) 18%, transparent)" }}
        >
          {state.checkedIn ? "Checked in" : "Checked out"}
        </span>
      </div>

      <div>
        <div className="font-heading text-stat font-bold tracking-tight tabular-nums">
          {now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
        </div>
        <div className="mt-0.5 text-caption text-band-muted">
          {state.detail
            ? state.detail
            : checkedInAt
              ? `Checked in at ${checkedInAt}`
              : "You have not checked in yet"}
        </div>
      </div>

      {error ? <div className="text-caption font-semibold text-warning-line theme-light:text-warning">{error}</div> : null}

      <Button
        disabled={pending || (!state.canCheckIn && !state.canCheckOut)}
        onClick={state.canCheckOut ? onCheckOut : onCheckIn}
        // `hover:bg-band-button/90` is load-bearing, not decoration. The default
        // variant ships `hover:bg-primary/80`, and passing `bg-surface` alone
        // leaves that untouched — so on hover the button turned near-black
        // behind near-black text and the label vanished. The same trap
        // `avatar-upload.tsx` documents: a base colour here does not override
        // a hover colour there.
        //
        // The previous `hover:brightness-[1.06]` could never have helped:
        // white is already at full brightness, so it was a no-op sitting
        // where a real hover state was needed.
        className="h-auto rounded-md bg-band-button px-3 py-3 text-sm font-bold text-band-button-ink transition-[background-color,transform] duration-150 ease-out hover:bg-band-button/90 active:translate-y-px disabled:opacity-50 motion-reduce:transition-none"
      >
        {pending ? "Saving…" : state.canCheckOut ? "Check out" : "Check in"}
      </Button>

      <div className="flex justify-between gap-3 border-t border-band-ink/15 pt-3 text-xs text-band-muted">
        <span className="truncate">{state.shift}</span>
        {/* Was an em-dash standing in for "no hours yet", which reads as a
            missing value rather than a real state. */}
        <span className="shrink-0">
          {state.hoursToday === null ? "Not started" : `${state.hoursToday}h today`}
        </span>
      </div>
    </div>
  )
}
