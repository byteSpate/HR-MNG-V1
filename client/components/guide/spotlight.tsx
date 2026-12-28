"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { RiCursorLine } from "@remixicon/react"

import { findPlace, isPlaceThere } from "@/components/guide/places"
import { Button } from "@/components/ui/button"
import { FILL } from "@/lib/design/fills"
import { UI } from "@/lib/guides/guides"
import { backStop, digits, inWords, moveOn, nextStop, placeBox, type Box, type GuideLanguage, type GuideStep, type Words } from "@/lib/guides/run"
import { cn } from "@/lib/utils"

const EDGE = 6
const PHONE = 640
/** A list or a calendar that is open over the page. The guide steps aside for it. */
const LISTS = '[role="listbox"], [data-slot="popover-content"]'
/** A closed list can stay on the page with no size. */
const isListOpen = () => [...document.querySelectorAll(LISTS)].some((el) => el.getBoundingClientRect().height > 0)

interface View {
  hole: Box
  x: number
  y: number
  docked: boolean
  /** In a look: where Next goes, or null at the end. */
  next: number | null
  /** In a look: where Back goes, or null at the start. */
  back: number | null
  /** The page still loads, so more places may come. */
  isLoading: boolean
}

/** Brings the place into view at once. A slow scroll would still be moving when the next stop starts. */
function reveal(el: HTMLElement, isPress: boolean) {
  const inWindow = !!el.closest('[role="dialog"]')
  // A tall place goes to the top, so the words fit under it.
  const tall = el.getBoundingClientRect().height > window.innerHeight / (window.innerWidth < PHONE ? 4 : 2)
  el.scrollIntoView({ block: inWindow ? "nearest" : tall ? "start" : "center", behavior: "instant" })
  if (!inWindow && tall) window.scrollBy({ top: -16, behavior: "instant" })
  // So Enter works on the lit button. A window keeps its own focus.
  if (isPress && !inWindow) (el.matches("a, button") ? el : el.querySelector<HTMLElement>("a"))?.focus({ preventScroll: true })
}

export function Spotlight({
  step,
  i,
  language,
  onMove,
  onFinish,
  onClose,
  onLanguage,
}: {
  step: GuideStep
  i: number
  language: GuideLanguage
  onMove: (i: number) => void
  onFinish: () => void
  onClose: () => void
  onLanguage: (language: GuideLanguage) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const [view, setView] = useState<View | null>(null)
  const { stops, isLook } = step
  const stop = stops[i]
  const next = isLook ? (view?.next ?? null) : i + 1 < stops.length ? i + 1 : null
  // A press cannot be taken back, so Back only goes over words.
  const back = isLook ? (view?.back ?? null) : i > 0 && !stops[i - 1].press ? i - 1 : null
  const isWaiting = !!isLook && next === null && !!view?.isLoading
  const t = (words: Words) => inWords(words, language)

  const move = useEffectEvent((to: number | "end") => (to === "end" ? onClose() : onMove(to)))
  const close = useEffectEvent(onClose)

  useEffect(() => {
    let frame = 0
    let goneSince: number | null = null
    let shown = false
    let last = ""
    const draw = (next: View | null) => {
      const text = JSON.stringify(next)
      if (text !== last) setView(next)
      last = text
    }
    const tick = (now: number) => {
      const el = findPlace(stop.at)
      if (el) goneSince = null
      else goneSince ??= now
      const to = moveOn(stops, i, isPlaceThere, goneSince === null ? 0 : now - goneSince)
      if (to !== i) return move(to)
      frame = requestAnimationFrame(tick)
      if (!el || isListOpen()) return draw(null)
      if (!shown) {
        shown = true
        reveal(el, !!stop.press)
        if (!stop.press && !el.closest('[role="dialog"]')) nextButton.current?.focus({ preventScroll: true })
      }
      const r = el.getBoundingClientRect()
      const hole = { x: r.x - EDGE, y: r.y - EDGE, width: r.width + 2 * EDGE, height: r.height + 2 * EDGE }
      const size = { width: box.current!.offsetWidth, height: box.current!.offsetHeight }
      draw({
        next: isLook ? nextStop(stops, i, isPlaceThere) : null,
        back: isLook ? backStop(stops, i, isPlaceThere) : null,
        isLoading: document.querySelector('main [data-slot="skeleton"]') !== null,
        hole, ...placeBox(hole, size, { width: window.innerWidth, height: window.innerHeight }),
      })
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [stops, i, stop, isLook])

  useEffect(() => {
    // Before the page hears it, so the first Escape closes the guide and not the window under it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isListOpen()) return
      event.stopImmediatePropagation()
      event.preventDefault()
      close()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  const hole = view?.hole
  const right = hole ? hole.x + hole.width : 0
  const bottom = hole ? hole.y + hole.height : 0

  return createPortal(
    <div className={cn("fixed inset-0 z-60 pointer-events-none", !view && "invisible")}>
      {hole ? (
        <>
          {/* Four dim parts around the lit place. They take every press, so only the lit place works. */}
          {[
            { left: 0, top: 0, right: 0, height: Math.max(0, hole.y) },
            { left: 0, top: Math.max(0, bottom), right: 0, bottom: 0 },
            { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.height },
            { left: right, top: hole.y, right: 0, height: hole.height },
          ].map((style, part) => (
            <div key={part} aria-hidden className="pointer-events-auto fixed bg-scrim/50" style={style} />
          ))}
          {/* In a guide that only explains, a press must not open a window under the words. */}
          <div
            aria-hidden
            className={cn("fixed rounded-md border-2 border-success-bright", isLook && "pointer-events-auto")}
            style={{ left: hole.x, top: hole.y, width: hole.width, height: hole.height }}
          />
        </>
      ) : null}
      <div
        ref={box}
        role="dialog"
        aria-label={t(step.name)}
        aria-live="polite"
        data-guide-box
        lang={language === "BN" ? "bn" : "en"}
        className="pointer-events-auto fixed w-85 max-w-[calc(100vw-24px)] rounded-xl bg-surface p-4 shadow-float duration-150 animate-in fade-in-0 motion-reduce:animate-none"
        style={{ left: view?.x ?? 0, top: view?.y ?? 0 }}
      >
        <p className="text-caption font-semibold text-ink-muted">
          {t(step.name)}
          {stops.length > 1 && !isLook ? ` · ${digits(i + 1, language)}/${digits(stops.length, language)}` : ""}
        </p>
        {/* On a phone, when the place fills the screen, only what to do stays. The words would cover the form. */}
        <p className={cn("mt-1 text-body leading-relaxed", view?.docked && stop.press && "max-sm:hidden")}>{t(stop.say)}</p>
        {stop.press ? (
          <p className="mt-2 flex items-start gap-2 rounded-md bg-action-soft px-3 py-2 text-body-sm font-semibold text-action-ink">
            <RiCursorLine className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t(stop.press)}
          </p>
        ) : null}
        <div className="mt-3 flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>{t(UI.skip)}</Button>
          <Button
            variant="ghost"
            size="sm"
            lang={language === "BN" ? "en" : "bn"}
            className="mr-auto"
            onClick={() => onLanguage(language === "BN" ? "EN" : "BN")}
          >
            {language === "BN" ? "English" : "বাংলা"}
          </Button>
          {back !== null ? (
            <Button variant="outline" size="sm" onClick={() => onMove(back)}>{t(UI.back)}</Button>
          ) : null}
          {stop.press ? null : (
            <Button
              ref={nextButton}
              size="sm"
              className={cn(FILL.action, "aria-disabled:opacity-50")}
              aria-disabled={isWaiting}
              onClick={isWaiting ? undefined : next === null ? onFinish : () => onMove(next)}
            >
              {t(next === null && !isWaiting ? UI.finish : UI.next)}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
