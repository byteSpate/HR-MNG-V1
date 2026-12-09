"use client"

import { useState } from "react"
import { RiCheckLine } from "@remixicon/react"
import { toast } from "sonner"

import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { markThemeIntroSeen, setOwnTheme } from "@/lib/api/auth"
import type { ThemeName } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { applyTheme } from "@/lib/design/apply-theme"
import { FILL } from "@/lib/design/fills"
import { DEFAULT_THEME, THEMES, themePalette, type ThemeAttr } from "@/lib/design/tokens"
import { cn } from "@/lib/utils"

/** One line about each theme, for the first-time window. */
const THEME_HINT: Record<ThemeName, string> = {
  DEEP_GREEN: "A dark green menu and green buttons.",
  LEGACY: "Black and white. The look you know.",
  LIGHT_MENU: "A white menu with a green band.",
}

/** A tiny picture of a theme: its side menu colour with its button colour on top. */
export function ThemeSwatch({ attr }: { attr: ThemeAttr }) {
  const colours = themePalette(attr)
  // The small square shows the theme's button colour, or its band colour
  // when the button is the same colour as the menu (Light menu is white on white).
  const mark = colours["band-button"] === colours.rail ? colours.band : colours["band-button"]
  return (
    <span
      aria-hidden="true"
      className="relative size-5 shrink-0 overflow-hidden rounded border border-line"
      style={{ background: colours.rail }}
    >
      <span className="absolute right-0.5 bottom-0.5 size-2.5 rounded-sm" style={{ background: mark }} />
    </span>
  )
}

/** A bigger picture of a theme: the side menu, the welcome band and a button. */
function ThemePreview({ attr }: { attr: ThemeAttr }) {
  const c = themePalette(attr)
  return (
    <span aria-hidden="true" className="flex h-16 w-full overflow-hidden rounded-md border border-line bg-surface-sunken">
      <span className="flex w-1/4 flex-col gap-1 border-r p-1.5" style={{ background: c.rail, borderColor: c["rail-edge"] }}>
        <span className="h-1.5 rounded-sm" style={{ background: c["rail-active"] }} />
        <span className="h-1 w-3/4 rounded-sm opacity-50" style={{ background: c["rail-muted"] }} />
        <span className="h-1 w-2/3 rounded-sm opacity-50" style={{ background: c["rail-muted"] }} />
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-1.5">
        <span className="flex h-6 items-end justify-end rounded-sm p-1" style={{ background: c.band }}>
          <span className="h-2 w-6 rounded-sm" style={{ background: c["band-button"] }} />
        </span>
        <span className="flex gap-1">
          <span className="h-3 flex-1 rounded-sm bg-surface" />
          <span className="h-3 w-5 rounded-sm" style={{ background: c.action }} />
        </span>
      </span>
    </span>
  )
}

/**
 * Picks a theme: it shows at once and is then saved on the account, so a phone
 * and a computer match. If the save fails, the old theme comes back. Used by
 * the account menu and by the first-time window, so both behave the same.
 */
export function useChooseTheme() {
  const { user, accessToken, setSession } = useSession()
  const current: ThemeName = user?.theme ?? DEFAULT_THEME

  async function choose(next: ThemeName) {
    if (!user || !accessToken || next === current) return
    const before = user
    applyTheme(next)
    setSession(accessToken, { ...user, theme: next })
    try {
      await setOwnTheme(accessToken, next)
    } catch {
      applyTheme(before.theme)
      setSession(accessToken, before)
      toast.error("Your theme was not saved. Check your connection and try again.")
    }
  }

  return { current, choose }
}

/**
 * Shown once per account, the first time someone opens the app after themes
 * were added. Their look does not change by itself (everyone starts on Legacy);
 * this tells them the choice exists and where to find it later. Picking a theme
 * or closing the window is saved, so it never comes back.
 *
 * An account the server has not marked either way (an older server) is treated
 * as seen, so the window never shows by mistake.
 */
export function ThemeIntroDialog() {
  const { user, accessToken, setSession } = useSession()
  const { current, choose } = useChooseTheme()
  const [closed, setClosed] = useState(false)

  const open = !!user && user.themeIntroSeen === false && !closed

  function close() {
    setClosed(true)
    if (!user || !accessToken) return
    setSession(accessToken, { ...user, themeIntroSeen: true })
    // If this fails the window may show once more next time. That is harmless.
    void markThemeIntroSeen(accessToken).catch(() => {})
  }

  return (
    <AppDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      size="md"
      title="New: choose your colours"
      description="You can now pick how the app looks. Your look has not changed. Pick a theme below to try it, or keep the one you have."
      footer={
        <Button onClick={close} className={cn(FILL.action, "h-auto rounded-md px-4 py-2 text-body-sm font-bold")}>
          Done
        </Button>
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Theme">
        {THEMES.map((theme) => {
          const selected = theme.id === current
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => void choose(theme.id)}
              className={cn(
                "flex flex-col gap-2 rounded-lg border p-2.5 text-left transition-[border-color,box-shadow] duration-150 ease-out",
                "hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                selected ? "border-action shadow-[0_0_0_1px_var(--color-action)]" : "border-line"
              )}
            >
              <ThemePreview attr={theme.attr} />
              <span className="flex items-center justify-between gap-2">
                <span className="text-body-sm font-bold text-ink">{theme.label}</span>
                {selected ? <RiCheckLine className="size-4 text-action-ink" aria-hidden /> : null}
              </span>
              <span className="text-caption text-ink-muted">{THEME_HINT[theme.id]}</span>
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-body-sm text-ink-muted">
        You can change this any time. Click your name at the top right, then pick a theme under <b className="text-ink-body">Theme</b>.
      </p>
    </AppDialog>
  )
}
