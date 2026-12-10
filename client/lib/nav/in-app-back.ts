"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"

/*
 * How many pages the visitor has moved through inside the app since the tab
 * opened. A back link uses it to tell "came here from another page of ours"
 * (go back there, to the same place on that page) from "opened this link
 * directly" (no page of ours to go back to, so go to the list instead).
 */
let moves = 0
let last: string | null = null

/** Mount once, in a shell that stays mounted across pages. */
export function useTrackInAppMoves() {
  // The path only: useSearchParams here would put the whole shell behind a
  // Suspense boundary. A move inside one page (?person=) is not a new page.
  const pathname = usePathname()
  useEffect(() => {
    if (last !== null && last !== pathname) moves += 1
    last = pathname
  }, [pathname])
}

export function hasInAppPageBehind(): boolean {
  return moves > 0
}
