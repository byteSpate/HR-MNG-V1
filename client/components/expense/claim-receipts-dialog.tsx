"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { RiExternalLinkLine } from "@remixicon/react"

import { ApiError } from "@/lib/api/client"
import { getClaimReceiptUrl, listClaimReceipts, uploadClaimReceipt } from "@/lib/api/expenses"
import type { ExpenseClaim } from "@/lib/api/types"
import { PanelAlert } from "@/components/dashboard/record-kit"
import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, FileUpload } from "@/components/ui/file-upload"
import { Skeleton } from "@/components/ui/skeleton"

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function addedOn(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

/**
 * The receipts on one claim, for the person who sent it and for everyone who
 * reviews it. The person who sent it can add one while the claim is pending.
 * The server decides who may open or add them.
 */
export function ClaimReceiptsDialog({
  claim,
  accessToken,
  canAdd,
  onClose,
}: {
  claim: ExpenseClaim
  accessToken: string
  canAdd: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [opening, setOpening] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const receipts = useQuery({
    queryKey: ["expenses", "receipts", claim.id],
    queryFn: () => listClaimReceipts(accessToken, claim.id),
  })

  async function add(file: File) {
    try {
      await uploadClaimReceipt(accessToken, claim.id, file)
    } finally {
      // After a refusal too: the claim may have been decided a moment ago.
      await queryClient.invalidateQueries({ queryKey: ["expenses"] })
    }
  }

  async function open(id: string) {
    setOpening(id)
    setError(null)
    // Opened on the click itself. A tab opened after the wait for the address
    // is what a pop-up blocker stops.
    const tab = window.open("", "_blank")
    if (tab) tab.opener = null
    try {
      // The address works for five minutes only, so it is asked for on each click.
      const { url } = await getClaimReceiptUrl(accessToken, id)
      if (tab) tab.location.href = url
      else window.location.assign(url)
    } catch (err) {
      tab?.close()
      setError(err instanceof ApiError ? err.message : "The receipt did not open. Please try again.")
    } finally {
      setOpening(null)
    }
  }

  return (
    <AppDialog
      open
      onOpenChange={(next) => !next && onClose()}
      title="Receipts"
      description={claim.name ?? claim.category.name}
    >
      <div className="space-y-3">
        {error ? <PanelAlert>{error}</PanelAlert> : null}

        {receipts.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : receipts.isError ? (
          <PanelAlert>
            {receipts.error instanceof ApiError ? receipts.error.message : "The receipts did not load."}{" "}
            <Button
              variant="link"
              className="h-auto p-0 text-caption font-semibold underline"
              onClick={() => void receipts.refetch()}
            >
              Try again
            </Button>
          </PanelAlert>
        ) : receipts.data.length === 0 ? (
          <p className="text-body-sm text-ink-muted">This claim has no receipt.</p>
        ) : (
          <ul className="divide-y divide-line">
            {receipts.data.map((receipt) => (
              <li key={receipt.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="text-body-sm font-semibold break-words text-ink-body">{receipt.fileName}</div>
                  <div className="text-caption text-ink-muted">
                    {fileSize(receipt.bytes)}, added {addedOn(receipt.uploadedAt)}
                  </div>
                </div>
                <Button
                  variant="outline"
                  className="shrink-0"
                  disabled={opening !== null}
                  aria-label={`Open ${receipt.fileName}`}
                  onClick={() => void open(receipt.id)}
                >
                  <RiExternalLinkLine className="size-4" aria-hidden />
                  {opening === receipt.id ? "Opening" : "Open"}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {canAdd ? (
          <div className="space-y-2 border-t border-line pt-3">
            <FileUpload
              accept={DOCUMENT_ACCEPT}
              maxBytes={DOCUMENT_MAX_BYTES}
              label="Add receipt"
              onSelect={add}
            />
            <p className="text-caption text-ink-muted">
              PDF or image, up to 10 MB. You can add a receipt until the claim is approved or rejected.
            </p>
          </div>
        ) : null}
      </div>
    </AppDialog>
  )
}
