"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { RiCloseLine } from "@remixicon/react"

// A click outside closes a dialog again (owner, 2026-12-10, second pass). The
// main forms keep what was typed as a draft instead (lib/drafts.ts), so
// closing is like putting the form down, not throwing it away.
function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-scrim/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Below 768 px: full width, from the bottom edge, with room for the phone's home
 * bar. `dvh` shrinks with the keyboard, so Save stays above it.
 */
const BOTTOM_ON_PHONE =
  "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[92dvh] max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:pb-home-bar max-md:duration-200 max-md:data-open:zoom-in-100 max-md:data-closed:zoom-out-100 max-md:data-open:slide-in-from-bottom-8 max-md:data-closed:slide-out-to-bottom-8 motion-reduce:max-md:data-open:slide-in-from-bottom-0 motion-reduce:max-md:data-closed:slide-out-to-bottom-0"

/** A long form's buttons stay in view while it scrolls. */
const FOOTER_ON_PHONE =
  "max-md:[&_[data-slot=dialog-footer]]:sticky max-md:[&_[data-slot=dialog-footer]]:bottom-0 max-md:[&_[data-slot=dialog-footer]]:z-10 max-md:[&_[data-slot=dialog-footer]]:mb-0 max-md:[&_[data-slot=dialog-footer]]:flex-row max-md:[&_[data-slot=dialog-footer]]:flex-wrap max-md:[&_[data-slot=dialog-footer]]:rounded-none max-md:[&_[data-slot=dialog-footer]]:bg-surface-subtle max-md:[&_[data-slot=dialog-footer]>button]:flex-1"

function DialogContent({
  className,
  children,
  showCloseButton = true,
  fromBottom = false,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  /** On a phone the window is a full-width sheet at the bottom. Turned on by `AppDialog`. */
  fromBottom?: boolean
}) {
  const popup = React.useRef<HTMLDivElement>(null)
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={popup}
        data-slot="dialog-content"
        // Start in the first field. By default it is the first thing that can be
        // focused, which can be a "?" button, and then its help covers the window.
        // With a finger, no field: the keyboard would jump up at once.
        initialFocus={(openType) => {
          const box = popup.current
          if (!box || box.contains(document.activeElement)) return false
          if (openType === "touch") return box
          return box.querySelector<HTMLElement>("input:not([type=hidden],[type=file],:disabled), textarea:not(:disabled), select:not(:disabled), [role=combobox], button[aria-pressed]:not(:disabled)") ?? true
        }}
        className={cn(
          // `svh`, not `vh`: on mobile browsers `100vh` excludes the
          // collapsing address bar, which parks a tall form's submit button
          // underneath the browser chrome.
          "fixed top-1/2 left-1/2 z-50 grid max-h-[85svh] w-[calc(100%-2rem)] max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl bg-popover p-4 text-body text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          fromBottom && [BOTTOM_ON_PHONE, FOOTER_ON_PHONE],
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <RiCloseLine
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-title-sm font-bold",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-body text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
