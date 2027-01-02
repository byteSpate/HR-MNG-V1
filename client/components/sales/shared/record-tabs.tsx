"use client"

import { useEffect, useState, type ReactNode } from "react"
import type { RemixiconComponentType } from "@remixicon/react"

import { replaceAddress } from "@/lib/nav/window-back"
import { cn } from "@/lib/utils"
import { PhoneTabs } from "@/components/sales/shared/phone-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export interface RecordTab<T extends string> {
  value: T
  label: string
  content: ReactNode
  /** A small picture before the label. Optional: a tab without one reads as before. */
  icon?: RemixiconComponentType
  /** How many are inside. Zero and unknown show nothing. */
  count?: number | null
  /** Said in red in place of the count, like "1 late". */
  alert?: string | null
  /** Called when a person is about to open it, to load it early. */
  onIntent?: () => void
}

/** The tab named in `?tab=`, or the first tab when it is missing or unknown. */
export function pickTab<T extends string>(tabs: readonly { value: T }[], wanted: string | null): T {
  return tabs.find((t) => t.value === wanted)?.value ?? tabs[0].value
}

/**
 * Full-width tabs for one record's page (spec 2026-09-28 §1.3). The open tab
 * lives in `?tab=`, so a link, a refresh or Back opens the same tab, and a
 * link with no `?tab` still opens the first one. `replaceState`, not a
 * navigation: switching tabs must not refetch the page or add history steps.
 */
export function RecordTabs<T extends string>({ tabs, initialTab, wanted, main = tabs.slice(0, 3).map((t) => t.value) }: {
  tabs: RecordTab<T>[]
  /** The three a phone shows. The others are behind More. */
  main?: readonly T[]
  initialTab: string | null
  /** Set by the page to open a tab from outside the bar. A new object each time, so asking twice works. */
  wanted?: { tab: T } | null
}) {
  const [tab, setTab] = useState<string | null>(initialTab)
  const [seen, setSeen] = useState(wanted)
  if (wanted && wanted !== seen) {
    setSeen(wanted)
    setTab(wanted.tab)
  }
  // A tab can disappear (Money only shows once Won). Fall back rather than show nothing.
  const current = pickTab(tabs, tab)

  const writeAddress = (value: T) => {
    const url = new URL(window.location.href)
    if (value === tabs[0].value) url.searchParams.delete("tab")
    else url.searchParams.set("tab", value)
    replaceAddress(url)
  }
  const choose = (value: T) => {
    setTab(value)
    writeAddress(value)
  }
  // The address follows a tab the page opened too.
  useEffect(() => {
    if (wanted) writeAddress(wanted.tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted])

  return (
    <Tabs value={current} onValueChange={(v) => choose(v as T)} className="mt-4 gap-3">
      <PhoneTabs tabs={tabs} main={main} value={current} onChange={choose} />
      <TabsList variant="line" className="hidden w-full flex-wrap justify-start md:flex md:h-auto overflow-y-hidden border-b border-line pb-0">
        {tabs.map((t) => (
          <TabsTrigger
            key={t.value}
            value={t.value}
            onPointerEnter={t.onIntent}
            onFocus={t.onIntent}
            // The shared trigger draws its underline 5px below the tab, outside
            // this 32px bar, and the bar clips it, so it never showed. Here it sits
            // on the tab's own bottom edge, inside the bar. It grows out from the
            // middle in 200ms (transform and opacity only) and does not move for
            // reduced motion.
            className="gap-1.5 text-caption font-bold group-data-horizontal/tabs:after:bottom-0 after:origin-center after:scale-x-50 after:transition-[opacity,transform] after:duration-200 after:ease-out data-active:after:scale-x-100 motion-reduce:after:transition-none"
          >
            {/* Ten tabs with their numbers do not fit beside the menu on a laptop. The words matter more. */}
            {t.icon ? <t.icon className={cn("size-3.5 shrink-0", tabs.length > 8 ? "hidden 2xl:block" : "")} aria-hidden /> : null}
            {t.label}
            {t.alert ? (
              <span className="rounded-sm bg-danger-soft px-1.5 text-caption font-semibold text-danger tabular-nums">{t.alert}</span>
            ) : t.count ? (
              <span className="rounded-sm bg-surface-sunken px-1.5 text-caption font-semibold text-ink-muted tabular-nums">{t.count}</span>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>
          {/* A soft 200ms fade when a tab opens, so the switch is seen. It
              plays once per mount and is reduced to a plain fade for anyone
              who asks for less motion (globals.css). */}
          <div className="fade-in">{t.content}</div>
        </TabsContent>
      ))}
    </Tabs>
  )
}
