"use client"

import { useEffect } from "react"
import { RiCheckLine, RiQuestionLine } from "@remixicon/react"

import { isHidden, useGuide, useGuideOfPage } from "@/components/guide/guide-provider"
import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import { FILL } from "@/lib/design/fills"
import { guideOf, HIDDEN, UI, type GuideId } from "@/lib/guides/guides"
import { digits, inWords, stepRows, type GuideLanguage, type StepStates, type Words } from "@/lib/guides/run"
import { cn } from "@/lib/utils"

function LanguageChoice() {
  const { language, setLanguage } = useGuide()!
  const choice = (value: GuideLanguage, label: string, lang: string) => (
    <button
      type="button"
      lang={lang}
      aria-pressed={language === value}
      onClick={() => setLanguage(value)}
      className={cn(
        "h-7 cursor-pointer rounded-md px-2 text-caption font-semibold focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:px-3",
        language === value ? "bg-surface text-ink" : "text-ink-muted hover:text-ink"
      )}
    >
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Language of the steps" className="flex rounded-md bg-surface-sunken p-0.5">
      {choice("EN", "English", "en")}
      {choice("BN", "বাংলা", "bn")}
    </div>
  )
}

/**
 * The first steps of a page, one by one. `states` says which steps cannot be shown now and why.
 * `facts` are steps that the data shows are done, whoever did them.
 */
export function StartHere({
  guide: id,
  states = {},
  facts = [],
  onlyNext = false,
}: {
  guide: GuideId
  states?: StepStates
  facts?: string[]
  /** For a page in the middle of the work: one line with the next step. */
  onlyNext?: boolean
}) {
  const guide = useGuide()
  useGuideOfPage(id)
  const mine = guide?.mine
  const mark = guide?.mark
  const factText = facts.join()
  useEffect(() => {
    if (mine && mark && factText) mark(id, factText.split(","))
  }, [mine, mark, id, factText])

  if (!guide || !mine || (isHidden(mine, id) && !guide.asked)) return null
  const { language, show, setAsked } = guide
  const t = (words: Words) => inWords(words, language)
  const n = (value: number) => digits(value, language)
  const rows = stepRows(guideOf(id).steps, mine.marks[id] ?? [], states)
  const doneCount = rows.filter((row) => row.done).length
  const isAllDone = doneCount === rows.length
  const next = rows.find((row) => row.isNext)
  const hide = () => {
    setAsked(false)
    guide.mark(id, [HIDDEN])
  }
  const lang = language === "BN" ? "bn" : "en"
  const progress = language === "BN" ? `${n(rows.length)}টার মধ্যে ${n(doneCount)}টা শেষ` : `${doneCount} of ${rows.length} done`

  if (onlyNext) {
    if (!next) return null
    return (
      <section data-start-here lang={lang} aria-label={t(UI.start)} className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-line bg-action-soft px-4 py-3">
        <div className="mr-auto min-w-0">
          <p className="text-body font-semibold">{t(next.step.name)}</p>
          <p className="text-caption text-ink-soft">{t(next.step.about)} · {progress}</p>
        </div>
        <Button variant="outline" size="sm" aria-label={`${t(UI.showMe)}: ${t(next.step.name)}`} onClick={() => show(id, next.step.id)}>{t(UI.showMe)}</Button>
      </section>
    )
  }

  return (
    <section data-start-here lang={lang} aria-label={t(UI.start)} className="mb-4 overflow-hidden rounded-md border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-3 bg-action-soft px-4 py-3 sm:px-5">
        <div className="mr-auto min-w-0">
          <Heading level="section">{t(isAllDone ? UI.allDone : UI.start)}</Heading>
          <p className="text-body-sm text-ink-soft">{isAllDone ? t(UI.allDoneAbout) : progress}</p>
        </div>
        <LanguageChoice />
        <Button variant="ghost" size="sm" onClick={hide}>{t(isAllDone ? UI.close : UI.notNow)}</Button>
      </header>
      {isAllDone && !guide.asked ? null : (
        <ol className="divide-y divide-line">
          {rows.map(({ step, done, isNext, wait }, i) => (
            <li key={step.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-bold",
                  done ? "bg-success text-on-dark" : isNext ? "border-2 border-action text-action-ink" : "border border-line-strong text-ink-muted"
                )}
              >
                {done ? <RiCheckLine className="size-4" aria-label={t(UI.finish)} /> : n(i + 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-body font-semibold", (done || wait) && "text-ink-muted")}>{t(step.name)}</p>
                <p className="text-body-sm text-ink-muted">{t(!done && wait ? wait : step.about)}</p>
              </div>
              {wait ? null : (
                <Button
                  variant={isNext ? "default" : "outline"}
                  size="sm"
                  className={isNext ? FILL.action : undefined}
                  aria-label={`${t(done ? UI.showAgain : UI.showMe)}: ${t(step.name)}`}
                  onClick={() => show(id, step.id)}
                >
                  {t(done ? UI.showAgain : UI.showMe)}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** In place of the steps, for a person who has no work here yet. */
export function NothingToDoYet({ guide: id }: { guide: GuideId }) {
  const guide = useGuide()
  useGuideOfPage(id)
  const language = guide?.language ?? "EN"
  return (
    <section lang={language === "BN" ? "bn" : "en"} className="flex flex-wrap items-start gap-3 rounded-md border border-line bg-surface p-5">
      <div className="mr-auto min-w-0 max-w-[68ch]">
        <Heading level="section">{inWords(UI.nothingYet, language)}</Heading>
        <p className="mt-1 text-body-sm text-ink-muted">{inWords(UI.nothingYetAbout, language)}</p>
      </div>
      {guide?.mine ? <LanguageChoice /> : null}
    </section>
  )
}

/** The `?` in the header. It brings back steps that were put away, so it shows only then. */
export function GuideTrigger() {
  const guide = useGuide()
  if (!guide?.guide || !isHidden(guide.mine, guide.guide) || guide.asked) return null
  const label = inWords(guideOf(guide.guide).title, guide.language)
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      className="rounded-sm border-line text-ink-muted hover:bg-surface-hover"
      onClick={() => {
        guide.setAsked(true)
        window.scrollTo({ top: 0 })
      }}
    >
      <RiQuestionLine className="size-4" />
    </Button>
  )
}
