"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { RiCheckLine, RiQuestionLine } from "@remixicon/react"

import { isHidden, useGuide, useGuideOfPage, type AnyGuideId } from "@/components/guide/guide-provider"
import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import { FILL } from "@/lib/design/fills"
import { FIRST_LISTS, listPages, type FirstListId } from "@/lib/guides/first-lists"
import { guideOf, HIDDEN, isGuide, UI, type GuideId } from "@/lib/guides/guides"
import { LOOK, pageGuideOf, type PageGuideId } from "@/lib/guides/pages"
import { digits, inWords, stepRows, type GuideLanguage, type StepRow, type StepStates, type Words } from "@/lib/guides/run"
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
  const { language, show } = guide
  const t = (words: Words) => inWords(words, language)
  const rows = stepRows(guideOf(id).steps, mine.marks[id] ?? [], states)
  const next = rows.find((row) => row.isNext)

  if (onlyNext) {
    if (!next) return null
    return (
      <section data-start-here lang={langOf(language)} aria-label={t(UI.start)} className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-line bg-action-soft px-4 py-3">
        <div className="mr-auto min-w-0">
          <p className="text-body font-semibold">{t(next.step.name)}</p>
          <p className="text-caption text-ink-soft">{t(next.step.about)} · {progressOf(rows, language)}</p>
        </div>
        <Button variant="outline" size="sm" aria-label={`${t(UI.showMe)}: ${t(next.step.name)}`} onClick={() => show(id, next.step.id)}>{t(UI.showMe)}</Button>
      </section>
    )
  }

  return <StepList id={id} rows={rows} onShow={(step) => show(id, step)} />
}

const langOf = (language: GuideLanguage) => (language === "BN" ? "bn" : "en")

function progressOf(rows: StepRow[], language: GuideLanguage) {
  const all = digits(rows.length, language)
  const done = digits(rows.filter((row) => row.done).length, language)
  return language === "BN" ? `${all}টার মধ্যে ${done}টা শেষ` : `${done} of ${all} done`
}

function StepList({ id, rows, note, onShow }: { id: AnyGuideId; rows: StepRow[]; note?: Words; onShow: (step: string) => void }) {
  const { language, asked, setAsked, mark } = useGuide()!
  const t = (words: Words) => inWords(words, language)
  const isAllDone = rows.every((row) => row.done)
  const hide = () => {
    setAsked(false)
    mark(id, [HIDDEN])
  }
  return (
    <section data-start-here lang={langOf(language)} aria-label={t(UI.start)} className="mb-4 overflow-hidden rounded-md border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-3 bg-action-soft px-4 py-3 sm:px-5">
        <div className="mr-auto min-w-0">
          <Heading level="section">{t(isAllDone ? UI.allDone : UI.start)}</Heading>
          <p className="text-body-sm text-ink-soft">{isAllDone ? t(UI.allDoneAbout) : progressOf(rows, language)}</p>
        </div>
        <LanguageChoice />
        <Button variant="ghost" size="sm" onClick={hide}>{t(isAllDone ? UI.close : UI.notNow)}</Button>
      </header>
      {isAllDone && !asked ? null : (
        <ol className="divide-y divide-line">
          {rows.map(({ step, done, isNext, wait }, i) => (
            <li key={step.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-bold",
                  done ? "bg-success text-on-dark" : isNext ? "border-2 border-action text-action-ink" : "border border-line-strong text-ink-muted"
                )}
              >
                {done ? <RiCheckLine className="size-4" aria-label={t(UI.finish)} /> : digits(i + 1, language)}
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
                  onClick={() => onShow(step.id)}
                >
                  {t(done ? UI.showAgain : UI.showMe)}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {note ? <p className="border-t border-line px-4 py-3 text-body-sm text-ink-muted sm:px-5">{t(note)}</p> : null}
    </section>
  )
}

/** The first pages of a role. A page gets its tick when the person has read its short guide. */
export function FirstPages({ list, hide = [] }: { list: FirstListId; hide?: readonly PageGuideId[] }) {
  const guide = useGuide()
  useGuideOfPage(list)
  const mine = guide?.mine
  if (!guide || !mine || (isHidden(mine, list) && !guide.asked)) return null
  const pages = listPages(list).filter((page) => !hide.includes(page.id))
  const rows = stepRows(
    pages.map((page) => ({ id: page.id, ...pageGuideOf(page.id) })),
    pages.filter((page) => mine.marks[page.id]?.includes(LOOK)).map((page) => page.id),
    {}
  )
  return <StepList id={list} rows={rows} note={UI.everyPage} onShow={(id) => guide.look(id as PageGuideId, pages.find((page) => page.id === id)!.href)} />
}

/** In place of the steps, for a person who has no work here yet. */
export function NothingToDoYet({ guide: id }: { guide: GuideId }) {
  const guide = useGuide()
  useGuideOfPage(id)
  const language = guide?.language ?? "EN"
  return (
    <section lang={langOf(language)} className="flex flex-wrap items-start gap-3 rounded-md border border-line bg-surface p-5">
      <div className="mr-auto min-w-0 max-w-[68ch]">
        <Heading level="section">{inWords(UI.nothingYet, language)}</Heading>
        <p className="mt-1 text-body-sm text-ink-muted">{inWords(UI.nothingYetAbout, language)}</p>
      </div>
      {guide?.mine ? <LanguageChoice /> : null}
    </section>
  )
}

/**
 * The `?` in the header. With a list on the page, it brings the list back after it was put away.
 * On every other page it explains the page, and it says so in words until the person has pressed it once.
 */
export function GuideTrigger() {
  const guide = useGuide()
  const pathname = usePathname()
  if (!guide?.mine) return null
  const { guide: list, page, mine, language, asked } = guide
  if (list) {
    if (!isHidden(mine, list) || asked) return null
    const title = isGuide(list) ? guideOf(list).title : FIRST_LISTS[list].title
    return (
      <TriggerButton
        label={inWords(title, language)}
        onClick={() => {
          guide.setAsked(true)
          window.scrollTo({ top: 0 })
        }}
      />
    )
  }
  if (!page) return null
  return <TriggerButton label={inWords(UI.thisPage, language)} isNew={!mine.marks[page]?.length} onClick={() => guide.look(page, pathname)} />
}

function TriggerButton({ label, isNew = false, onClick }: { label: string; isNew?: boolean; onClick: () => void }) {
  return (
    <Button
      variant="outline"
      size={isNew ? "default" : "icon"}
      aria-label={label}
      title={label}
      className={cn(
        "relative rounded-sm border-line hover:bg-surface-hover",
        isNew ? "bg-action-soft min-w-9 px-2 pointer-coarse:min-w-11 text-body-sm font-semibold text-action-ink" : "text-ink-muted"
      )}
      onClick={onClick}
    >
      <RiQuestionLine className="size-4" aria-hidden />
      {isNew ? <span className="max-md:hidden">{label}</span> : null}
    </Button>
  )
}
