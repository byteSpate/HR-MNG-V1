"use client"

import type { ReactNode } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { useBackCloses } from "@/lib/nav/window-back"

import { cx } from "./classes"
import { DIALOG_BODY_CLASS, dialogWidthClass, type DialogSize } from "./dialog-sizes"

/*
 * One dialog for the whole app. `size` sets the desktop width.
 * On a phone it opens from the bottom, full width. The header and the footer stay in
 * place and the body scrolls, so the buttons stay reachable when the keyboard is open.
 * The footer buttons share one row on a phone, each at least 44 px high.
 *
 * Use <AppDialog> for the common case. Use the parts (Frame, Header, Body, Footer)
 * when the content is swapped inside one open dialog, for example loading, then a form.
 */

export function AppDialogFrame({ size = "md", guide, children }: { size?: DialogSize; guide?: string; children: ReactNode }) {
  return <DialogContent fromBottom data-guide={guide} className={cx("flex flex-col gap-0 overflow-hidden p-0", dialogWidthClass(size))}>{children}</DialogContent>
}

export function AppDialogHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <DialogHeader className="shrink-0 px-4 pt-4 pr-12 pb-3">
      <DialogTitle className="font-heading text-title-sm font-bold">{title}</DialogTitle>
      {description ? <DialogDescription className="text-body-sm">{description}</DialogDescription> : null}
    </DialogHeader>
  )
}

export function AppDialogBody({ children }: { children: ReactNode }) {
  return <div className={cx("px-4 py-3", DIALOG_BODY_CLASS)}>{children}</div>
}

export function AppDialogFooter({ children }: { children: ReactNode }) {
  return (
    <DialogFooter className="m-0 shrink-0 flex-row flex-wrap justify-end gap-2 rounded-none border-t border-line bg-surface-subtle px-4 py-3 max-sm:[&>button]:flex-1">
      {children}
    </DialogFooter>
  )
}

/** Opens and closes it. On a phone, Back closes the window first, then leaves the page. */
export function AppDialogRoot({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  useBackCloses(open, () => onOpenChange(false))
  return <Dialog open={open} onOpenChange={onOpenChange}>{children}</Dialog>
}

/** A form inside the frame: put the Body and the Footer in it, and Enter saves. */
export function AppDialogForm({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {children}
    </form>
  )
}

export function AppDialog({
  open,
  onOpenChange,
  size = "md",
  guide,
  title,
  description,
  footer,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  size?: DialogSize
  /** Its name for the in-app guide. */
  guide?: string
  title: ReactNode
  description?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <AppDialogRoot open={open} onOpenChange={onOpenChange}>
      <AppDialogFrame size={size} guide={guide}>
        <AppDialogHeader title={title} description={description} />
        <AppDialogBody>{children}</AppDialogBody>
        {footer ? <AppDialogFooter>{footer}</AppDialogFooter> : null}
      </AppDialogFrame>
    </AppDialogRoot>
  )
}
