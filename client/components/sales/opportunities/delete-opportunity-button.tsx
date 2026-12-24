"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { deleteOpportunity } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunitySummary } from "@/lib/api/types"
import { ConfirmDeleteDialog, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"

/**
 * Deletes an Opportunity added by mistake. The server decides: it refuses one
 * with money, a delivery, real project work or a Hand-over on it, and its
 * sentence is shown word for word under the button.
 */
export function DeleteOpportunityButton({ deal }: { deal: OpportunitySummary }) {
  const { accessToken } = useSession()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  const remove = useMutation({
    mutationFn: () => deleteOpportunity(accessToken!, deal.id),
    onSuccess: () => {
      toast.success(`${deal.serial} deleted.`)
      router.replace("/sales/opportunities")
      // Lists, counts, tasks and meetings all named it. Its own pages are left
      // alone: asking for them again would only bring back "does not exist".
      queryClient.removeQueries({ queryKey: salesKeys.opportunity(deal.id), type: "inactive" })
      void queryClient.invalidateQueries({
        queryKey: ["sales"],
        predicate: (query) => !query.queryKey.includes(deal.id),
      })
    },
    onSettled: () => setOpen(false),
  })

  return (
    <>
      <Button
        type="button"
        onClick={() => { remove.reset(); setOpen(true) }}
        className="h-auto rounded-md border border-line bg-surface px-2.5 py-1.5 text-caption font-bold text-danger hover:bg-danger-tint"
      >
        Delete
      </Button>
      {remove.isError ? <div className="basis-full"><PanelAlert>{toMessage(remove.error)}</PanelAlert></div> : null}
      <ConfirmDeleteDialog
        open={open}
        what={`${deal.serial} ${deal.name}`}
        detail={`This also deletes its ${deal.track === "SOFTWARE_DEVELOPMENT" ? "modules" : "products"}, quotes, comments and document links${deal.project ? `, and project ${deal.project.serial}` : ""}. Its tasks and meetings stay on the account.`}
        pending={remove.isPending}
        onCancel={() => setOpen(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}
