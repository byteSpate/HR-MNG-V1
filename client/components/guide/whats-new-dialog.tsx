"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { useGuide } from "@/components/guide/guide-provider"
import { langOf, LanguageChoice } from "@/components/guide/start-here"
import { AppDialog } from "@/components/ds/app-dialog"
import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { inWords, type Words } from "@/lib/guides/run"
import { NEWS, NEWS_ID, NEWS_WORDS, newsFor } from "@/lib/guides/whats-new"

/** Shown once per account. It waits for the one-time colours window, so two windows never open together. */
export function WhatsNewDialog() {
  const guide = useGuide()
  const { user } = useSession()
  const router = useRouter()
  const [closed, setClosed] = useState(false)
  if (!guide?.mine || !user) return null

  const { mine, language, mark } = guide
  const t = (words: Words) => inWords(words, language)
  const items = newsFor(user)
  // Nothing new for this person: no window, and nothing is marked as read.
  const isOpen = items.length > 0 && !closed && user.themeIntroSeen !== false && !mine.marks[NEWS]?.includes(NEWS_ID)
  const close = () => {
    setClosed(true)
    mark(NEWS, [NEWS_ID])
  }

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={<span lang={langOf(language)}>{t(NEWS_WORDS.title)}</span>}
      description={<span lang={langOf(language)}>{t(NEWS_WORDS.about)}</span>}
      footer={<Button className={FILL.action} onClick={close}>{t(NEWS_WORDS.close)}</Button>}
    >
      <div className="flex"><LanguageChoice /></div>
      <ul lang={langOf(language)} className="mt-2 divide-y divide-line">
        {items.map(({ id, title, text, href }) => (
          <li key={id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <Heading level="card">{t(title)}</Heading>
              <p className="mt-0.5 text-body-sm text-ink-muted">{t(text)}</p>
            </div>
            {href ? (
              <Button
                variant="outline"
                size="sm"
                aria-label={`${t(NEWS_WORDS.open)}: ${t(title)}`}
                onClick={() => {
                  close()
                  router.push(href)
                }}
              >
                {t(NEWS_WORDS.open)}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </AppDialog>
  )
}
