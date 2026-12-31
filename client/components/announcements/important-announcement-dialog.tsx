"use client"

import { useEffect, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { AnnouncementText } from "@/components/announcements/announcement-text"
import { AppDialog } from "@/components/ds/app-dialog"
import { useGuide } from "@/components/guide/guide-provider"
import { Button } from "@/components/ui/button"
import { announcementKeys, listAnnouncementPopups } from "@/lib/api/announcements"
import { markNotificationRead, notificationKeys } from "@/lib/api/notifications"
import type { AnnouncementPopup } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { NEWS, newsIsDone } from "@/lib/guides/whats-new"

const FRESH_MS = 5 * 60_000

/** Closed without "I have read it". Forgotten on a reload, so they come back the next time the app is opened. */
const later = new Set<string>()

/**
 * Important announcements, one at a time, when somebody opens the app or goes
 * to another page. Never in the middle of a page: a form may be half filled.
 * It waits for the one-time windows, so two windows never open together.
 */
export function ImportantAnnouncementDialog() {
  const { accessToken, user } = useSession()
  const guide = useGuide()
  const queryClient = useQueryClient()
  const pathname = usePathname()
  // An announcement is open on the Announcements page. The pop-up waits until that window is closed.
  const isReading = useSearchParams().has("open") && pathname.endsWith("/announcements")
  const [, redraw] = useState(0)
  const queryKey = announcementKeys.popups(user?.id)
  const isTurn = !!user && user.themeIntroSeen !== false && !!guide?.mine && newsIsDone(user, guide.mine.marks[NEWS])

  const { data } = useQuery({
    queryKey,
    queryFn: () => listAnnouncementPopups(accessToken!),
    enabled: !!accessToken && isTurn,
    staleTime: FRESH_MS,
    refetchOnWindowFocus: false,
  })

  const userId = user?.id
  useEffect(() => {
    queryClient.refetchQueries({ queryKey: announcementKeys.popups(userId), type: "active", stale: true })
  }, [pathname, queryClient, userId])

  const waiting = (data ?? []).filter((a) => !later.has(a.notificationId))
  const [current] = waiting
  if (!isTurn || isReading || !current) return null

  const close = () => {
    later.add(current.notificationId)
    redraw((n) => n + 1)
  }
  const read = () => {
    queryClient.setQueryData<AnnouncementPopup[]>(queryKey, (all) => all?.filter((a) => a.id !== current.id))
    // Not saved means it only opens once more the next time.
    markNotificationRead(accessToken!, current.notificationId)
      .catch(() => {})
      .finally(() => queryClient.invalidateQueries({ queryKey: notificationKeys.all }))
  }

  return (
    <AppDialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={current.title}
      description={waiting.length > 1 ? `Important announcement. ${waiting.length - 1} more after this.` : "Important announcement"}
      footer={
        <>
          <Button variant="outline" onClick={close}>Read later</Button>
          <Button className={FILL.action} onClick={read}>I have read it</Button>
        </>
      }
    >
      <AnnouncementText body={current.body} />
    </AppDialog>
  )
}
