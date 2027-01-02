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
/** What a filter or tab inside an open window wrote. It sits on the window's step, so it is put back when that step goes. */
let address: URL | null = null

const onTop = () => (window.history.state as Record<string, unknown> | null)?.[KEY]

/**
 * Changes the page address without a history step. Use it in place of
 * `history.replaceState`, so the change is not lost when it is made in a window.
 * `tellRouter` also updates `useSearchParams`.
 */
export function replaceAddress(url: URL, { tellRouter = false } = {}) {
  if (open.length > 0) address = url
  const token = onTop()
  // The router reads the new address only when its own mark is not in the state.
  window.history.replaceState(tellRouter ? (token ? { [KEY]: token } : null) : window.history.state, "", url)
}

function putAddressBack() {
  if (open.length > 0) return
  const url = address
  address = null
  // Another page may have opened meanwhile. Its address is its own.
  if (url && url.pathname === window.location.pathname) window.history.replaceState(window.history.state, "", url)
}

function onPop(event: PopStateEvent) {
  if (quiet > 0) {
    quiet -= 1
    event.stopImmediatePropagation()
    putAddressBack()
    return
  }
  const top = open.pop()
  if (!top) return
  event.stopImmediatePropagation()
  putAddressBack()
  top.close()
}

/** Two windows that close together are one step back of two. */
function removeSteps() {
  const steps = toRemove
  toRemove = 0
  if (steps === 0) return
  if (!onTop()) {
    if (open.length === 0) address = null
    return
  }
  quiet += 1
  window.history.go(-steps)
}

/** Adds the step for one open window. Answers how to take it off again. */
export function addWindowStep(close: () => void): () => void {
  if (!isListening) {
    window.addEventListener("popstate", onPop, { capture: true })
    isListening = true
  }
  const token = `w${(next += 1)}`
  // After this tick, so an effect that React runs twice adds one step, not two.
  const timer = window.setTimeout(() => {
    window.history.pushState({ ...window.history.state, [KEY]: token }, "")
    open.push({ token, close })
  }, 0)
  return () => {
    window.clearTimeout(timer)
    const at = open.findIndex((w) => w.token === token)
    if (at < 0) return
    open.splice(at, 1)
    toRemove += 1
    queueMicrotask(removeSteps)
  }
}

export function useBackCloses(isOpen: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!isOpen || !window.matchMedia(PHONE).matches) return
    return addWindowStep(() => latest.current())
  }, [isOpen])
}
