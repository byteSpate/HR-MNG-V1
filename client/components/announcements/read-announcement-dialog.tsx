"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"

import { AnnouncementText } from "@/components/announcements/announcement-text"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { announcementKeys, getAnnouncement } from "@/lib/api/announcements"
import { markNotificationRead, notificationKeys } from "@/lib/api/notifications"
import type { AnnouncementItem, AnnouncementPopup } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })

/** One announcement in full. Its id is in the address, so the bell and the email can open it. */
export function ReadAnnouncementDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { accessToken, user } = useSession()
  const queryClient = useQueryClient()
  const { data, error } = useQuery({
    queryKey: announcementKeys.one(id),
    queryFn: () => getAnnouncement(accessToken!, id),
    enabled: !!accessToken,
    placeholderData: () => queryClient.getQueryData<AnnouncementItem[]>(announcementKeys.list)?.find((a) => a.id === id),
  })

  // It was read here, so it must not open again as a pop-up.
  const close = () => {
    const key = announcementKeys.popups(user?.id)
    const popup = queryClient.getQueryData<AnnouncementPopup[]>(key)?.find((a) => a.id === id)
    if (popup && accessToken && data) {
      queryClient.setQueryData<AnnouncementPopup[]>(key, (all) => all?.filter((a) => a.id !== id))
      markNotificationRead(accessToken, popup.notificationId)
        .catch(() => {})
        .finally(() => queryClient.invalidateQueries({ queryKey: notificationKeys.all }))
    }
    onClose()
  }

  return (
    <AppDialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={data?.title ?? "Announcement"}
      description={data ? (data.publishedAt ? day(data.publishedAt) : "Not published") : undefined}
      footer={<Button variant="outline" onClick={close}>Close</Button>}
    >
      {error ? (
        <PanelAlert>{toMessage(error)}</PanelAlert>
      ) : data ? (
        <AnnouncementText body={data.body} />
      ) : (
        <div className="space-y-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      )}
    </AppDialog>
  )
}
