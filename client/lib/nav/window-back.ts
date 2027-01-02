"use client"

import { useEffect, useRef } from "react"

/**
 * On a phone, Back closes the open window first, then leaves the page (owner,
 * 2027-01-02). An open window adds one history step at the same address. Back
 * takes that step off and closes the window. Closing it any other way takes the
 * step off quietly.
 *
 * The listener runs before the router's and stops it: the address did not
 * change, so there is nothing to load, and a page change already on its way
 * (Save, then open the new record) is not lost.
 */
const KEY = "__window"
const PHONE = "(max-width: 767px)"

const open: { token: string; close: () => void }[] = []
let quiet = 0
let toRemove = 0
let isListening = false
let next = 0

const onTop = () => (window.history.state as Record<string, unknown> | null)?.[KEY]

function onPop(event: PopStateEvent) {
  if (quiet > 0) {
    quiet -= 1
    event.stopImmediatePropagation()
    return
  }
  const top = open.pop()
  if (!top) return
  event.stopImmediatePropagation()
  top.close()
}

/** Two windows that close together are one step back of two. */
function removeSteps() {
  const steps = toRemove
  toRemove = 0
  if (steps === 0 || !onTop()) return
  quiet += 1
  window.history.go(-steps)
}

export function useBackCloses(isOpen: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!isOpen || !window.matchMedia(PHONE).matches) return
    if (!isListening) {
      window.addEventListener("popstate", onPop, { capture: true })
      isListening = true
    }
    const token = `w${(next += 1)}`
    // After this tick, so an effect that React runs twice adds one step, not two.
    const timer = window.setTimeout(() => {
      window.history.pushState({ ...window.history.state, [KEY]: token }, "")
      open.push({ token, close: () => latest.current() })
    }, 0)
    return () => {
      window.clearTimeout(timer)
      const at = open.findIndex((w) => w.token === token)
      if (at < 0) return
      open.splice(at, 1)
      toRemove += 1
      queueMicrotask(removeSteps)
    }
  }, [isOpen])
}
