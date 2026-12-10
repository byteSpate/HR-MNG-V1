"use client"

/*
 * Form drafts (owner, 2026-12-10). Closing a form by clicking outside it, by
 * Esc or by the X is like putting it down: next time it opens, what you typed
 * is still there. Cancel throws the draft away, and so does Save.
 *
 * Kept in this browser tab only (sessionStorage), so it survives moving
 * between pages and a page reload, and is gone when the tab closes or the
 * person signs out. Nothing goes to the server, so no Redis or database.
 * Files (a visiting card picture) are not kept: they cannot be stored here.
 */

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"

const PREFIX = "draft:"

type Draft = Record<string, unknown>

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage
  } catch {
    return null
  }
}

function read(key: string): Draft {
  const raw = storage()?.getItem(PREFIX + key)
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as Draft) : {}
  } catch {
    return {}
  }
}

function write(key: string, draft: Draft) {
  const store = storage()
  if (!store) return
  try {
    if (Object.keys(draft).length === 0) store.removeItem(PREFIX + key)
    else store.setItem(PREFIX + key, JSON.stringify(draft))
  } catch {
    // Storage full or blocked: the form still works, it just forgets.
  }
}

/** Whether a form has something kept from last time. */
export function hasDraft(key: string): boolean {
  return Object.keys(read(key)).length > 0
}

export function clearDraft(key: string) {
  storage()?.removeItem(PREFIX + key)
}

/** On sign-out: the next person at this computer must not see these. */
export function clearAllDrafts() {
  const store = storage()
  if (!store) return
  for (const name of Object.keys(store)) if (name.startsWith(PREFIX)) store.removeItem(name)
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * useState that is also kept in the form's draft. A value still equal to its
 * starting value is not kept, so an untouched form leaves no draft behind.
 */
export function useDraftState<T>(key: string | null, name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  // A null key is plain useState: the same form used for an edit keeps no draft.
  const [value, setValue] = useState<T>(() => {
    if (key === null) return initial
    const draft = read(key)
    return name in draft ? (draft[name] as T) : initial
  })
  const initialRef = useRef(initial)
  useEffect(() => {
    if (key === null) return
    const draft = read(key)
    if (same(value, initialRef.current)) delete draft[name]
    else draft[name] = value
    write(key, draft)
  }, [key, name, value])
  return [value, setValue]
}

/**
 * For the component that holds a draft form: `round` is the form's React key,
 * so "Start again" clears the draft and remounts the form empty.
 */
export function useDraftRound(key: string) {
  const [round, setRound] = useState(0)
  return {
    round,
    startAgain: () => {
      clearDraft(key)
      setRound((r) => r + 1)
    },
  }
}

/** Read once, when the form opens: was there something kept from last time? */
export function useRestoredDraft(key: string | null): boolean {
  const [restored] = useState(() => key !== null && hasDraft(key))
  return restored
}
